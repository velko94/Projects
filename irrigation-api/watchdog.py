from datetime import datetime
import json
import os
import time
from urllib import error, request

from backend.config import IS_AWS_LAMBDA
from database.factory import get_db_type
from database.zone_schema import format_duration

MAX_WATERING_MINUTES = 60
MAX_WATERING_SECONDS = MAX_WATERING_MINUTES * 60


def send_ntfy_alert(message: str, title: str = "Ravna Watchdog: Zone Shutoff") -> bool:
    topic = os.getenv("NTFY_TOPIC", "").strip()
    if not topic:
        return False

    base_url = os.getenv("NTFY_URL", "https://ntfy.sh").rstrip("/")
    url = f"{base_url}/{topic}"

    req = request.Request(
        url,
        data=message.encode("utf-8"),
        method="POST",
        headers={
            "Title": title,
            "Priority": "high",
            "Tags": "warning,droplet",
        },
    )
    try:
        with request.urlopen(req, timeout=5) as resp:
            return 200 <= resp.status < 300
    except error.URLError:
        return False


def send_sns_alert(message: str, subject: str = "Ravna Watchdog: Zone Shutoff") -> bool:
    topic_arn = os.getenv("SNS_TOPIC_ARN", "").strip()
    if not topic_arn:
        return False

    import boto3

    region = os.getenv("AWS_REGION", "eu-central-1")
    client = boto3.client("sns", region_name=region)
    client.publish(TopicArn=topic_arn, Subject=subject, Message=message)
    return True


def _get_active_and_stop_postgres(max_seconds: int, current_time: float, event_time: str) -> list[dict]:
    from database.connection import SessionLocal
    from database.zone_schema import DEFAULT_STATUS, ZoneModel, zone_to_dict

    stopped_zones: list[dict] = []
    db = SessionLocal()
    try:
        active_zones = db.query(ZoneModel).filter(ZoneModel.status == "on").all()
        for zone in active_zones:
            if zone.started_at is None:
                continue
            elapsed_seconds = int(current_time - float(zone.started_at))
            if elapsed_seconds > max_seconds:
                duration = format_duration(elapsed_seconds)
                zone.status = DEFAULT_STATUS
                zone.last_watered = event_time
                zone.last_watered_duration = duration
                zone.started_at = None
                db.commit()
                db.refresh(zone)
                stopped_zones.append(
                    zone_to_dict(
                        zone_id=int(zone.id),
                        name=zone.name,
                        status=zone.status,
                        last_watered=zone.last_watered,
                        last_watered_duration=zone.last_watered_duration,
                        include_id=True,
                    )
                )
        return stopped_zones
    finally:
        db.close()


def _get_active_and_stop_dynamo(max_seconds: int, current_time: float, event_time: str) -> list[dict]:
    from boto3.dynamodb.conditions import Attr
    from database.dynamo_repo import DynamoZoneRepository
    from database.zone_schema import DEFAULT_STATUS, zone_to_dict

    repo = DynamoZoneRepository()
    table = repo.table
    stopped_zones: list[dict] = []

    response = table.scan(FilterExpression=Attr("status").eq("on"))
    items = response.get("Items", [])
    while "LastEvaluatedKey" in response:
        response = table.scan(
            FilterExpression=Attr("status").eq("on"),
            ExclusiveStartKey=response["LastEvaluatedKey"],
        )
        items.extend(response.get("Items", []))

    for item in items:
        started_at_raw = item.get("started_at")
        if started_at_raw is None:
            continue
        elapsed_seconds = int(current_time - float(started_at_raw))
        if elapsed_seconds > max_seconds:
            zone_id = int(item["zone_id"])
            duration = format_duration(elapsed_seconds)
            table.update_item(
                Key={"zone_id": zone_id},
                UpdateExpression=(
                    "SET #st = :s, last_watered = :w, "
                    "last_watered_duration = :d, started_at = :sa"
                ),
                ExpressionAttributeNames={"#st": "status"},
                ExpressionAttributeValues={
                    ":s": DEFAULT_STATUS,
                    ":w": event_time,
                    ":d": duration,
                    ":sa": None,
                },
            )
            stopped_zones.append(
                zone_to_dict(
                    zone_id=zone_id,
                    name=item.get("name"),
                    status=DEFAULT_STATUS,
                    last_watered=event_time,
                    last_watered_duration=duration,
                    include_id=True,
                )
            )

    return stopped_zones


def run_watchdog(max_seconds: int = MAX_WATERING_SECONDS) -> dict:
    """Runs watchdog against DynamoDB in AWS Lambda/dynamo mode or PostgreSQL locally."""
    db_type = get_db_type()
    current_time = time.time()
    event_time = datetime.now().strftime("%Y-%m-%d-%H:%M")

    if IS_AWS_LAMBDA or db_type == "dynamo":
        stopped_zones = _get_active_and_stop_dynamo(max_seconds, current_time, event_time)
        active_backend = "dynamo"
    else:
        stopped_zones = _get_active_and_stop_postgres(max_seconds, current_time, event_time)
        active_backend = "postgres"

    alerts_sent = {"ntfy": 0, "sns": 0}
    for zone in stopped_zones:
        zone_name = zone.get("name") or f"Zone {zone.get('id')}"
        duration = zone.get("last_watered_duration") or ">60m"
        msg = f"Stopped '{zone_name}' (id={zone.get('id')}) after {duration} (limit: {MAX_WATERING_MINUTES}m)."

        if send_ntfy_alert(msg):
            alerts_sent["ntfy"] += 1
        try:
            if send_sns_alert(msg):
                alerts_sent["sns"] += 1
        except Exception:
            pass

    return {
        "backend": active_backend,
        "stopped_count": len(stopped_zones),
        "stopped_zones": stopped_zones,
        "alerts_sent": alerts_sent,
    }


if __name__ == "__main__":
    print(json.dumps(run_watchdog(), ensure_ascii=False))