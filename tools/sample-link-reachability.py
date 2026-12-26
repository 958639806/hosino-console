#!/usr/bin/env python3
"""Sample a fixed HTTPS endpoint and atomically publish the latest result."""

import argparse
from contextlib import closing
import http.client
import json
import math
import os
from pathlib import Path
from queue import Empty, Queue
import tempfile
from threading import Thread
import time
from urllib.parse import urlsplit


def check_https(target, timeout, replies):
    started = time.monotonic()
    path = target.path or "/"
    if target.query:
        path += "?" + target.query

    port = target.port or 443
    try:
        with closing(http.client.HTTPSConnection(target.hostname, port, timeout=timeout)) as conn:
            conn.request("GET", path, headers={"Connection": "close", "User-Agent": "hosino-link-probe"})
            with conn.getresponse() as response:
                delay_ms = round((time.monotonic() - started) * 1000)
                status = "reachable" if 200 <= response.status < 500 else "error"
                replies.put((status, delay_ms, response.status))
    except TimeoutError:
        replies.put(("timeout", None, None))
    except (OSError, ValueError, http.client.HTTPException):
        replies.put(("error", None, None))


def sample(target, timeout):
    # Bound the whole sample, including DNS and a slow response header.
    replies = Queue()
    Thread(target=check_https, args=(target, timeout, replies), daemon=True).start()
    try:
        status, delay_ms, http_status = replies.get(timeout=timeout)
    except Empty:
        status, delay_ms, http_status = "timeout", None, None

    return {
        "status": status,
        "sampledAt": time.time_ns() // 1_000_000,
        "delayMs": delay_ms,
        "httpStatus": http_status,
    }


def cpu_ticks():
    try:
        with open("/proc/stat", encoding="ascii") as source:
            fields = source.readline().split()
        if fields[:1] != ["cpu"] or len(fields) < 5:
            return None
        ticks = [int(x) for x in fields[1:9]]
        return sum(ticks), sum(ticks[3:5])
    except (OSError, ValueError):
        return None


def host_metrics(previous, sampled_at):
    """Only optional numeric resource counters. Do not include addresses or process names."""
    result = {"sampledAt": sampled_at}
    current = cpu_ticks()
    if previous and current:
        total, idle = current[0] - previous[0], current[1] - previous[1]
        if total > 0 and 0 <= idle <= total:
            result["cpuPercent"] = round(100 * (total - idle) / total, 1)
    try:
        with open("/proc/meminfo", encoding="ascii") as source:
            fields = {}
            for line in source:
                key, _, value = line.partition(":")
                if key in ("MemTotal", "MemAvailable", "SwapTotal", "SwapFree"):
                    fields[key] = int(value.split()[0]) * 1024
            result["memory"] = {"total": fields.get("MemTotal"), "available": fields.get("MemAvailable")}
            result["swap"] = {"total": fields.get("SwapTotal"), "available": fields.get("SwapFree")}
    except (OSError, ValueError, IndexError):
        pass
    try:
        result["load"] = os.getloadavg()
        with open("/proc/uptime", encoding="ascii") as source:
            result["uptimeSec"] = float(source.read().split()[0])
    except (AttributeError, OSError, ValueError, IndexError):
        pass
    for key, directory in (("disk", "/"), ("tmp", "/tmp")):
        try:
            fs = os.statvfs(directory)
            result[key] = {
                "total": fs.f_blocks * fs.f_frsize,
                "available": fs.f_bavail * fs.f_frsize,
                "inodesTotal": fs.f_files or None,
                "inodesAvailable": fs.f_favail if fs.f_files else None,
            }
        except (AttributeError, OSError):
            pass
    return result


def publish(path, result):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", prefix=".link-reachability-", dir=path.parent, delete=False
        ) as output:
            temporary = Path(output.name)
            json.dump(result, output, separators=(",", ":"))
            output.write("\n")
        temporary.chmod(0o640)
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target_https_url")
    parser.add_argument("output_json", type=Path)
    parser.add_argument("--timeout", type=float, default=5.0, help="maximum sample time in seconds")
    parser.add_argument("--include-host", action="store_true", help="also publish numeric host metrics to a restricted reader")
    args = parser.parse_args()

    try:
        target = urlsplit(args.target_https_url)
        port = target.port
    except ValueError:
        parser.error("invalid target URL")
    if (target.scheme != "https" or not target.hostname or port == 0
            or target.username is not None or target.password is not None or target.fragment):
        parser.error("pass an HTTPS URL without credentials or a fragment")
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error("timeout must be a positive number of seconds")

    previous = cpu_ticks() if args.include_host else None
    result = sample(target, args.timeout)
    if args.include_host:
        result["host"] = host_metrics(previous, result["sampledAt"])
    publish(args.output_json, result)


if __name__ == "__main__":
    main()
