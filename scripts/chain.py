"""Keep the collection chain alive: start the next run unless one is already on its way.

GitHub starts the cron schedule of this repository only every few hours. Each collection
run therefore ends by starting its successor through `workflow_dispatch`, and the
successor waits in the environment `collector-takt` (a wait timer, no runner) before it
collects. The cron line remains as a watchdog that restarts a broken chain.

A run starts at most one successor, and only when no other run of the workflow is
queued, waiting or running, so the chain cannot multiply. A chained run that did not
wait (the environment or its timer is gone) starts none, so the chain cannot spin
either. The token never appears in output.
"""
import os
import time
from datetime import datetime, timezone
import httpx

WORKFLOW = "collect.yml"
ACTIVE = {"queued", "in_progress", "waiting", "pending", "requested"}
# The timer is 14 minutes. A chained run younger than this did not wait for it.
MIN_WAIT_SECONDS = 300


def successor_exists(runs, own_id):
    """True when another run of the workflow is already queued, waiting or running."""
    return any(str(run.get("id")) != str(own_id) and run.get("status") in ACTIVE for run in runs)


def waited_seconds(runs, own_id, now=None):
    """Seconds since this run was created, or None when that cannot be read."""
    now = now or datetime.now(timezone.utc)
    for run in runs:
        if str(run.get("id")) == str(own_id):
            try:
                return (now - datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))).total_seconds()
            except (KeyError, ValueError, AttributeError, TypeError):
                return None
    return None


def ensure_successor(env=None, request=httpx.request, sleep=time.sleep):
    env = os.environ if env is None else env
    repository, token = env.get("GITHUB_REPOSITORY", ""), env.get("GITHUB_TOKEN", "")
    ref, own_id = env.get("GITHUB_REF_NAME", ""), env.get("GITHUB_RUN_ID", "")
    if env.get("COLLECT_CHAIN", "") == "off":
        return "disabled"
    if not (repository and token and ref and own_id):
        return "configuration_missing"
    base = f"{env.get('GITHUB_API_URL', 'https://api.github.com').rstrip('/')}/repos/{repository}/actions/workflows/{WORKFLOW}"
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    for attempt in range(3):
        try:
            runs = request("GET", base + "/runs", params={"per_page": 30}, headers=headers, timeout=25).raise_for_status().json()["workflow_runs"]
            if successor_exists(runs, own_id):
                return "exists"
            waited = waited_seconds(runs, own_id)
            if env.get("COLLECT_CHAINED", "") == "true" and waited is not None and waited < MIN_WAIT_SECONDS:
                return "timer_missing"
            request("POST", base + "/dispatches", json={"ref": ref, "inputs": {"chained": "true"}}, headers=headers, timeout=25).raise_for_status()
            return "started"
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            if attempt < 2:
                sleep(5 * (attempt + 1))
    return "failed"


def main():
    status = ensure_successor()
    print(f"Next collection: {status}", flush=True)
    if status == "timer_missing":
        print("This chained run did not wait: check the wait timer of the environment collector-takt", flush=True)
    if status in ("failed", "configuration_missing", "timer_missing"):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
