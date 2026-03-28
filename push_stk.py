#!/usr/bin/env python3
"""Send an STK push via Lipana API.

Usage:
  Set environment variable LIPANA_SECRET_KEY (or pass --key).

  python push_stk.py --phone +254712345678 --amount 500

This script uses the sandbox base URL by default. Use --env production to send
to production (requires a live `lip_sk_live_...` key).
"""
import argparse
import os
import sys
import json
import requests
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()


def main():
    p = argparse.ArgumentParser(description="Send STK push via Lipana")
    p.add_argument("--phone", required=True, help="Phone number (e.g. +254712345678 or 254712345678)")
    p.add_argument("--amount", required=True, type=int, help="Amount in KES (integer)")
    p.add_argument("--key", help="Lipana secret key (overrides LIPANA_SECRET_KEY env)")
    p.add_argument("--env", choices=("sandbox", "production"), default=os.getenv("LIPANA_ENV", "sandbox"), help="Environment to use")
    args = p.parse_args()

    api_key = args.key or os.getenv("LIPANA_SECRET_KEY")
    if not api_key:
        print("Error: provide a secret key with --key or set LIPANA_SECRET_KEY environment variable")
        sys.exit(1)

    base = "https://api.lipana.dev/v1" if args.env == "production" else "https://api-sandbox.lipana.dev/v1"
    url = f"{base}/transactions/push-stk"

    headers = {
        "x-api-key": api_key,
        "Content-Type": "application/json",
    }

    payload = {"phone": args.phone, "amount": args.amount}

    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=30)
        try:
            body = resp.json()
        except Exception:
            body = resp.text

        print(f"HTTP {resp.status_code}")
        print(json.dumps(body, indent=2) if isinstance(body, dict) else body)
        resp.raise_for_status()
    except requests.exceptions.RequestException as e:
        print("Request failed:", str(e))
        sys.exit(2)


if __name__ == "__main__":
    main()
