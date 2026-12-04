"""Fail fast when GitHub COS secrets cannot HeadObject under token-usage/."""

from __future__ import annotations

import os
import sys
import uuid

from publish_immutable import client_from_environment


def cos_error_detail(error: Exception) -> str:
    status = getattr(error, "get_status_code", lambda: None)()
    code = getattr(error, "get_error_code", lambda: None)()
    message = getattr(error, "get_error_msg", lambda: str(error))()
    return f"status={status} code={code} message={message}"


def main() -> int:
    bucket = os.environ.get("COS_BUCKET")
    region = os.environ.get("COS_REGION")
    prefix = (os.environ.get("COS_PREFIX") or "").strip("/")
    if not bucket or not region or not prefix:
        print("COS_BUCKET, COS_REGION, and COS_PREFIX are required", file=sys.stderr)
        return 1
    if prefix != "token-usage":
        print(f"COS_PREFIX must be token-usage, got {prefix!r}", file=sys.stderr)
        return 1

    client = client_from_environment(region)
    probe_key = f"{prefix}/.release-probe-{uuid.uuid4()}"
    try:
        client.head_object(Bucket=bucket, Key=probe_key)
    except Exception as error:
        status = getattr(error, "get_status_code", lambda: None)()
        if status == 404:
            print(f"ok head 404 for missing probe key: {probe_key}")
            return 0
        print(
            "COS token-usage prefix probe failed. "
            "GitHub production COS_SECRET_ID/COS_SECRET_KEY must belong to "
            "lingostack-release-bot (or another identity with Head/Get/Put on token-usage/*). "
            f"{cos_error_detail(error)}",
            file=sys.stderr,
        )
        return 1

    print(f"unexpected probe object already exists: {probe_key}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())