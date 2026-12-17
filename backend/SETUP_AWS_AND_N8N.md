# Setup guide: AWS backend + n8n live notifications

Project: Fog Crash Early Warning (with the AHEAD camera and authority layer). Everything here is a **simulated demo**. Nothing in this guide sends real alerts to the public or connects to NHAI, 1033, SACHET or any telecom network.

Read `AHEAD_PLAN.md` (same folder) first for what we are building and the honesty rules. This file is the hands-on build.

---

## How to use this file with an AI assistant

Paste this whole file into a chat and say:

> Guide me through this setup one step at a time. Give me one step, wait for me to run it, and ask me to paste the output (with any account numbers and secrets removed). Do not move on until the check for that step passes. If a command fails, help me fix it before continuing. Do not ask me for AWS keys, bot tokens or passwords, and do not repeat any I paste by mistake. If something in this guide is wrong for my region or my AWS version, say so and propose the fix.

Rules for the person following it:
- Type secrets (AWS keys, Telegram token, webhook secret) only into your own terminal, the AWS console or n8n. Never into the chat, never into git.
- Run commands in a terminal where `REGION` and `ACCOUNT_ID` are set (Section 1.3). Every command uses them.
- Everything is tagged `project=fogwarn` and named `fogwarn-...` so it can be found and deleted (Section 15).
- Expect 4 to 6 hours the first time.

---

## 0. What you will have at the end

```
 simulator (laptop) ──MQTT/HTTPS──> AWS IoT Core ──rule──> Kinesis stream
 camera analyser (laptop) ──────────┘                          │
                                                               ▼
                                                  Lambda "fogwarn-detector"
                                                  (rules + state machine)
                                                       │            │
                                       DynamoDB tables ◄┘            └──> EventBridge bus "fogwarn-bus"
                                       (segment state, alerts, audit)          │
                                                                               ├─> API destination ──> n8n ──> Telegram "Control room (demo)"
   Admin dashboard ──HTTPS──> API Gateway ──> Lambda "fogwarn-api"            │
   (approve / edit / reject)        │                                          └─> (log target for debugging)
   Driver web app ──HTTPS───────────┘      approved alert + Hindi/English voice (Polly mp3 from S3)
```

Services used: IoT Core, Kinesis Data Streams, Lambda, DynamoDB, EventBridge, Polly, S3, API Gateway, IAM, CloudWatch, Budgets. Optional: Location Service (Section 12). n8n is **not** AWS. It is the last hop that notifies the "control room" phones live.

The delay we may report is only what the stamps in Section 11 measure, in our simulator.

---

## 1. Before anything else (30 minutes)

### 1.1 Tools

Install: AWS CLI v2, Python 3.12, Docker Desktop, `jq`, and (for the camera analyser) `pip`. Check:

```bash
aws --version
python3 --version
docker --version
jq --version
```

### 1.2 AWS account safety

1. Sign in to the AWS console as the account owner once. Turn on **MFA** for the root user. Then do not use root again.
2. In IAM, create a user `fogwarn-admin` (console access and CLI access). For a 4-day hackathon, attach `AdministratorAccess` to this one user **only if** the account is a throw-away or team account; otherwise ask the account owner for a narrower role. Turn on MFA for it.
3. Create an access key for CLI use and put it only into your terminal:

```bash
aws configure --profile fogwarn
```

(It asks for the key, the secret, a default region and an output format. Type them in the terminal prompt. Use `json`.)

```bash
export AWS_PROFILE=fogwarn
aws sts get-caller-identity
```

Check: the output shows your account id and the `fogwarn-admin` user.

### 1.3 Variables

Pick **one region** for everything. Preferred: Mumbai `ap-south-1` or Hyderabad `ap-south-2`.

```bash
export REGION=ap-south-1
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export AWS_DEFAULT_REGION=$REGION
echo $REGION $ACCOUNT_ID
```

If you open a new terminal, set these again.

### 1.4 Region availability check (do not skip)

The design needs these services in the chosen region. Check each (the service codes below are the ones AWS publishes; if a name is not found, check the console instead):

```bash
for s in iot kinesis lambda dynamodb events polly s3 apigateway; do
  n=$(aws ssm get-parameters-by-path --path /aws/service/global-infrastructure/regions/$REGION/services/$s --query 'length(Parameters)' --output text 2>/dev/null)
  echo "$s -> $n"
done
aws polly describe-voices --language-code hi-IN --query 'Voices[].[Id,SupportedEngines[0]]' --output text
aws polly describe-voices --language-code en-IN --query 'Voices[].[Id,SupportedEngines[0]]' --output text
```

Each service should print a number above 0 (or exist in the console in that region). Note the Hindi and Indian English voices. If a service is missing, stop and tell the team before continuing. Record the result in the team notes; it answers the open "is everything in Mumbai/Hyderabad" question.

### 1.5 Budget alarm (before creating anything)

Create `budget.json`:

```json
{
  "BudgetName": "fogwarn-demo",
  "BudgetLimit": { "Amount": "10", "Unit": "USD" },
  "TimeUnit": "MONTHLY",
  "BudgetType": "COST"
}
```

Create `notify.json` (put your own email in it locally; do not commit this file):

```json
[
  {
    "Notification": {
      "NotificationType": "ACTUAL",
      "ComparisonOperator": "GREATER_THAN",
      "Threshold": 80,
      "ThresholdType": "PERCENTAGE"
    },
    "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "YOUR_EMAIL_HERE" }]
  }
]
```

```bash
aws budgets create-budget --account-id $ACCOUNT_ID --budget file://budget.json --notifications-with-subscribers file://notify.json
```

Check: `aws budgets describe-budgets --account-id $ACCOUNT_ID` lists `fogwarn-demo`.

Cost note (verify on the AWS pricing pages): a Kinesis on-demand stream has an hourly charge even when idle, so **delete the stream when you are not working** (Section 15). Lambda, DynamoDB on-demand, IoT, EventBridge and Polly are very small at demo volume.

---

## 2. IAM roles

### 2.1 Lambda execution role

`trust-lambda.json`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Principal": { "Service": "lambda.amazonaws.com" }, "Action": "sts:AssumeRole" }]
}
```

```bash
aws iam create-role --role-name fogwarn-lambda-role --assume-role-policy-document file://trust-lambda.json --tags Key=project,Value=fogwarn
aws iam attach-role-policy --role-name fogwarn-lambda-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam attach-role-policy --role-name fogwarn-lambda-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaKinesisExecutionRole
```

`lambda-policy.json` (replace nothing; it uses the variables through the next command):

```bash
cat > lambda-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow",
      "Action": ["dynamodb:GetItem","dynamodb:PutItem","dynamodb:UpdateItem","dynamodb:Scan","dynamodb:Query"],
      "Resource": ["arn:aws:dynamodb:$REGION:$ACCOUNT_ID:table/fogwarn-*"] },
    { "Effect": "Allow",
      "Action": ["events:PutEvents"],
      "Resource": ["arn:aws:events:$REGION:$ACCOUNT_ID:event-bus/fogwarn-bus"] },
    { "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": ["arn:aws:s3:::fogwarn-audio-$ACCOUNT_ID-$REGION/*"] }
  ]
}
EOF
aws iam put-role-policy --role-name fogwarn-lambda-role --policy-name fogwarn-inline --policy-document file://lambda-policy.json
export LAMBDA_ROLE_ARN=$(aws iam get-role --role-name fogwarn-lambda-role --query Role.Arn --output text)
echo $LAMBDA_ROLE_ARN
```

Check: the role ARN prints. (Wait about 10 seconds after creating a role before using it in a Lambda.)

### 2.2 IoT rule role (IoT writes to Kinesis)

```bash
cat > trust-iot.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Principal": { "Service": "iot.amazonaws.com" }, "Action": "sts:AssumeRole" }] }
EOF
aws iam create-role --role-name fogwarn-iot-role --assume-role-policy-document file://trust-iot.json --tags Key=project,Value=fogwarn
cat > iot-policy.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": ["kinesis:PutRecord","kinesis:PutRecords"],
                  "Resource": "arn:aws:kinesis:$REGION:$ACCOUNT_ID:stream/fogwarn-readings" }] }
EOF
aws iam put-role-policy --role-name fogwarn-iot-role --policy-name fogwarn-iot-inline --policy-document file://iot-policy.json
export IOT_ROLE_ARN=$(aws iam get-role --role-name fogwarn-iot-role --query Role.Arn --output text)
```

### 2.3 Simulator user (can only publish)

The simulator and the camera analyser run on a laptop and publish readings. Give them a separate narrow user so the admin key is never used by scripts.

```bash
aws iam create-user --user-name fogwarn-sim --tags Key=project,Value=fogwarn
cat > sim-policy.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": "iot:Publish",
                  "Resource": "arn:aws:iot:$REGION:$ACCOUNT_ID:topic/fogwarn/readings/*" }] }
EOF
aws iam put-user-policy --user-name fogwarn-sim --policy-name fogwarn-sim-inline --policy-document file://sim-policy.json
aws iam create-access-key --user-name fogwarn-sim
```

The last command prints an access key once. Copy it **only** into a local profile:

```bash
aws configure --profile fogwarn-sim
```

Never paste it anywhere else. Check: `aws sts get-caller-identity --profile fogwarn-sim` shows the `fogwarn-sim` user.

---

## 3. DynamoDB

```bash
aws dynamodb create-table --table-name fogwarn-segment-state \
  --attribute-definitions AttributeName=segment_id,AttributeType=S \
  --key-schema AttributeName=segment_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST --tags Key=project,Value=fogwarn

aws dynamodb create-table --table-name fogwarn-alerts \
  --attribute-definitions AttributeName=alert_id,AttributeType=S \
  --key-schema AttributeName=alert_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST --tags Key=project,Value=fogwarn

aws dynamodb create-table --table-name fogwarn-audit \
  --attribute-definitions AttributeName=alert_id,AttributeType=S AttributeName=at_ms,AttributeType=N \
  --key-schema AttributeName=alert_id,KeyType=HASH AttributeName=at_ms,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST --tags Key=project,Value=fogwarn

aws dynamodb update-time-to-live --table-name fogwarn-segment-state \
  --time-to-live-specification Enabled=true,AttributeName=ttl
```

Check:

```bash
aws dynamodb list-tables --query 'TableNames[?starts_with(@, `fogwarn-`)]'
aws dynamodb put-item --table-name fogwarn-segment-state --item '{"segment_id":{"S":"test"},"state":{"S":"CLEAR"}}'
aws dynamodb get-item --table-name fogwarn-segment-state --key '{"segment_id":{"S":"test"}}'
aws dynamodb delete-item --table-name fogwarn-segment-state --key '{"segment_id":{"S":"test"}}'
```

Table meaning:
- `fogwarn-segment-state`: one row per road piece (about 100 m, per direction). Holds state (CLEAR, SUSPECT, CONFIRMED, CLEARING), recent vehicle speeds, the camera fog score and a `ttl`.
- `fogwarn-alerts`: one row per alert (DRAFT, APPROVED, REJECTED) with all stamps and the evidence.
- `fogwarn-audit`: append-only log of every decision.

**Segment ids** must not contain `#`, `+` or `/` (they are MQTT topic characters). Use the form `A1-E-112.4` (road A1, direction East, kilometre 112.4). These ids are made up for the demo.

---

## 4. S3 buckets (audio and camera clips)

```bash
export AUDIO_BUCKET=fogwarn-audio-$ACCOUNT_ID-$REGION
export CLIPS_BUCKET=fogwarn-clips-$ACCOUNT_ID-$REGION
for b in $AUDIO_BUCKET $CLIPS_BUCKET; do
  aws s3api create-bucket --bucket $b --region $REGION --create-bucket-configuration LocationConstraint=$REGION
  aws s3api put-public-access-block --bucket $b --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-tagging --bucket $b --tagging 'TagSet=[{Key=project,Value=fogwarn}]'
done
```

(If the region is `us-east-1`, drop the `--create-bucket-configuration` argument.) Check: `aws s3 ls | grep fogwarn`.

---

## 5. Polly voice lines (Hindi and English)

Pre-generating the audio keeps voice out of the measured delay.

```bash
mkdir -p audio && cd audio

aws polly synthesize-speech --engine neural --voice-id Kajal --language-code en-IN --output-format mp3 \
  --text "Stopped traffic ahead. Slow down now." critical_en.mp3
aws polly synthesize-speech --engine neural --voice-id Kajal --language-code hi-IN --output-format mp3 \
  --text "आगे ट्रैफिक रुका हुआ है। धीरे चलिए।" critical_hi.mp3
aws polly synthesize-speech --engine neural --voice-id Kajal --language-code en-IN --output-format mp3 \
  --text "Possible stopped vehicle ahead. Be ready to slow down." warning_en.mp3
aws polly synthesize-speech --engine neural --voice-id Kajal --language-code hi-IN --output-format mp3 \
  --text "आगे गाड़ी रुकी हो सकती है। धीरे चलने के लिए तैयार रहिए।" warning_hi.mp3

for f in *.mp3; do aws s3 cp $f s3://$AUDIO_BUCKET/audio/$f; done
cd ..
```

If Kajal or the neural engine is not available in your region (the check in 1.4 shows it), use `--engine standard --voice-id Aditi` instead. Check: `aws s3 ls s3://$AUDIO_BUCKET/audio/` lists four files; play one locally to hear it.

---

## 6. Kinesis stream and the IoT rule

```bash
aws kinesis create-stream --stream-name fogwarn-readings --stream-mode-details StreamMode=ON_DEMAND
aws kinesis wait stream-exists --stream-name fogwarn-readings
aws kinesis add-tags-to-stream --stream-name fogwarn-readings --tags project=fogwarn
export STREAM_ARN=$(aws kinesis describe-stream-summary --stream-name fogwarn-readings --query StreamDescriptionSummary.StreamARN --output text)
echo $STREAM_ARN
```

IoT rule. `rule.json`:

```bash
cat > rule.json <<EOF
{
  "sql": "SELECT *, timestamp() AS ingested_ms FROM 'fogwarn/readings/#'",
  "awsIotSqlVersion": "2016-03-23",
  "ruleDisabled": false,
  "actions": [
    { "kinesis": { "roleArn": "$IOT_ROLE_ARN", "streamName": "fogwarn-readings", "partitionKey": "\${segment_id}" } }
  ]
}
EOF
aws iot create-topic-rule --rule-name fogwarn_readings_to_kinesis --topic-rule-payload file://rule.json --tags project=fogwarn
```

The `ingested_ms` field is stamped by IoT (milliseconds since 1970). It is the second stage of the delay measurement.

Find your IoT endpoint (used by the simulator):

```bash
export IOT_ENDPOINT=$(aws iot describe-endpoint --endpoint-type iot:Data-ATS --query endpointAddress --output text)
echo $IOT_ENDPOINT
```

Check (publish one test reading and read it back from the stream):

```bash
aws iot-data publish --topic fogwarn/readings/A1-E-112.0 --cli-binary-format raw-in-base64-out \
  --payload '{"segment_id":"A1-E-112.0","vehicle_id":"v-test","speed_kmh":95,"observed_ms":1}' \
  --endpoint-url https://$IOT_ENDPOINT
SHARD=$(aws kinesis list-shards --stream-name fogwarn-readings --query 'Shards[0].ShardId' --output text)
IT=$(aws kinesis get-shard-iterator --stream-name fogwarn-readings --shard-id $SHARD --shard-iterator-type TRIM_HORIZON --query ShardIterator --output text)
aws kinesis get-records --shard-iterator $IT --query 'Records[].Data' --output text | base64 --decode
```

You should see the JSON including `ingested_ms`. If nothing appears: wait 5 seconds and retry; confirm the rule exists (`aws iot get-topic-rule --rule-name fogwarn_readings_to_kinesis`); confirm the role policy in 2.2.

---

## 7. EventBridge bus

```bash
aws events create-event-bus --name fogwarn-bus --tags Key=project,Value=fogwarn
```

A "log" rule is useful for debugging: it writes every event to CloudWatch Logs.

```bash
aws logs create-log-group --log-group-name /fogwarn/events
aws events put-rule --event-bus-name fogwarn-bus --name all-to-log --event-pattern '{"source":["fogwarn.detector","fogwarn.api"]}'
aws logs put-resource-policy --policy-name fogwarn-events-to-logs --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":[\"events.amazonaws.com\",\"delivery.logs.amazonaws.com\"]},\"Action\":[\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:$REGION:$ACCOUNT_ID:log-group:/fogwarn/events:*\"}]}"
aws events put-targets --event-bus-name fogwarn-bus --rule all-to-log --targets "Id=log,Arn=arn:aws:logs:$REGION:$ACCOUNT_ID:log-group:/fogwarn/events"
```

(The n8n target is added in Section 13, after n8n exists.)

---

## 8. The detector Lambda

Create a folder `lambda/` and save this as `lambda/detector.py`.

Starting values (HIGH, LOW, windows, vehicle count) are **guesses** to be tuned in the simulator. Report them as estimated.

```python
import base64
import json
import math
import os
import time
import uuid
from decimal import Decimal

import boto3

ddb = boto3.resource("dynamodb")
seg_t = ddb.Table(os.environ["SEG_TABLE"])
alert_t = ddb.Table(os.environ["ALERT_TABLE"])
audit_t = ddb.Table(os.environ["AUDIT_TABLE"])
events = boto3.client("events")
BUS = os.environ.get("BUS", "fogwarn-bus")

HIGH = 60            # km/h: "was moving fast"
LOW = 10             # km/h: "now near stopped"
HI_MEMORY_S = 15     # how long we remember a vehicle's recent fast speed
WINDOW_S = 10        # the collapse must be recent
MIN_VEHICLES = 2     # several cars must agree
CLEAR_SPEED = 40     # km/h: traffic has recovered
LONE_STOP_AFTER_S = 8
FOG_FRESH_S = 30


def dec(o):
    """DynamoDB does not accept floats."""
    return json.loads(json.dumps(o), parse_float=Decimal)


def warning_distance_m(approach_kmh):
    """System delay 3 s + driver reaction 1.5 s + braking at 4 m/s2, plus a 30% margin. An estimate."""
    v = max(approach_kmh, 100) / 3.6
    d = v * 3.0 + v * 1.5 + (v * v) / (2 * 4.0)
    return int(round(d * 1.3, -1))


def audit(alert_id, what, who="detector", extra=None):
    audit_t.put_item(Item=dec({"alert_id": alert_id, "at_ms": int(time.time() * 1000),
                                "what": what, "who": who, "extra": extra or {}}))


def raise_alert(seg, level, confidence, collapsed, trigger_observed_ms, trigger_ingested_ms, item, now_ms):
    alert_id = str(uuid.uuid4())
    approach = max([float(item["vehicles"][k]["hi"]) for k in collapsed] + [100.0])
    dist = warning_distance_m(approach)
    evidence = [{"source": "vehicle_feed", "vehicles_collapsed": len(collapsed),
                 "rule": f"speed from >= {HIGH} to < {LOW} km/h within {WINDOW_S} s"}]
    fog = item.get("fog_score")
    fog_ms = item.get("camera_ms")
    if fog is not None and fog_ms is not None and (now_ms - float(fog_ms)) / 1000 <= FOG_FRESH_S:
        evidence.append({"source": "camera", "fog_indicator": float(fog), "note": "indicator only, not metres of visibility"})
        confidence = min(0.99, confidence + 0.15)
    critical = level == "CRITICAL"
    row = {
        "alert_id": alert_id, "segment_id": seg, "level": level, "confidence": round(confidence, 2),
        "status": "DRAFT", "created_ms": now_ms,
        "observed_ms": trigger_observed_ms, "ingested_ms": trigger_ingested_ms, "detected_ms": now_ms,
        "warning_distance_m": dist, "evidence": evidence,
        "message_en": ("Stopped traffic ahead. Slow down now." if critical else "Possible stopped vehicle ahead. Be ready to slow down."),
        "message_hi": ("आगे ट्रैफिक रुका हुआ है। धीरे चलिए।" if critical else "आगे गाड़ी रुकी हो सकती है। धीरे चलने के लिए तैयार रहिए।"),
        "audio_en_key": "audio/critical_en.mp3" if critical else "audio/warning_en.mp3",
        "audio_hi_key": "audio/critical_hi.mp3" if critical else "audio/warning_hi.mp3",
        "simulated": True,
    }
    alert_t.put_item(Item=dec(row))
    audit(alert_id, "alert_created_draft", extra={"level": level})
    events.put_events(Entries=[{
        "EventBusName": BUS, "Source": "fogwarn.detector", "DetailType": "DangerConfirmed",
        "Detail": json.dumps({k: row[k] for k in ("alert_id", "segment_id", "level", "confidence",
                                                  "warning_distance_m", "message_en", "simulated")})}])
    return alert_id


def process(p):
    seg = p["segment_id"]
    now_ms = int(time.time() * 1000)
    resp = seg_t.get_item(Key={"segment_id": seg})
    item = resp.get("Item") or {"segment_id": seg, "state": "CLEAR", "vehicles": {}}

    # camera events only update the fog indicator
    if p.get("kind") == "fog_indicator":
        item["fog_score"] = Decimal(str(p["value"]))
        item["camera_ms"] = Decimal(str(p.get("observed_ms", now_ms)))
        item["ttl"] = int(now_ms / 1000) + 3600
        seg_t.put_item(Item=item)
        return

    vid = p["vehicle_id"]
    speed = float(p["speed_kmh"])
    t_ms = float(p["observed_ms"])
    t_s = t_ms / 1000.0
    veh = item.get("vehicles", {})
    prev = veh.get(vid)
    hi = speed
    if prev and t_s - float(prev["t"]) <= HI_MEMORY_S:
        hi = max(float(prev["hi"]), speed)
    veh[vid] = {"s": Decimal(str(speed)), "t": Decimal(str(t_s)), "hi": Decimal(str(hi))}
    veh = {k: x for k, x in veh.items() if t_s - float(x["t"]) <= 30}
    item["vehicles"] = veh

    collapsed = [k for k, x in veh.items()
                 if float(x["s"]) < LOW and float(x["hi"]) >= HIGH and t_s - float(x["t"]) <= WINDOW_S]
    recovered = len(veh) > 0 and all(float(x["s"]) >= CLEAR_SPEED for x in veh.values())

    state = item.get("state", "CLEAR")
    new = state
    if state in ("CLEAR", "CLEARING", "SUSPECT"):
        if len(collapsed) >= MIN_VEHICLES:
            new = "CONFIRMED"
        elif len(collapsed) == 1 and state != "SUSPECT":
            new = "SUSPECT"
            item["suspect_since"] = Decimal(str(t_s))
        elif state == "SUSPECT" and not collapsed:
            new = "CLEAR"
        elif state == "CLEARING" and recovered:
            new = "CLEAR"
    elif state == "CONFIRMED" and recovered:
        new = "CLEARING"

    if new == "CONFIRMED" and state != "CONFIRMED":
        raise_alert(seg, "CRITICAL", 0.85, collapsed, int(t_ms), int(float(p.get("ingested_ms", now_ms))), item, now_ms)
    elif (state == "SUSPECT" and new == "SUSPECT" and len(collapsed) == 1 and not item.get("lone_raised")
          and t_s - float(item.get("suspect_since", t_s)) >= LONE_STOP_AFTER_S):
        item["lone_raised"] = True
        raise_alert(seg, "WARNING", 0.5, collapsed, int(t_ms), int(float(p.get("ingested_ms", now_ms))), item, now_ms)
    if new == "CLEAR":
        item.pop("lone_raised", None)
        item.pop("suspect_since", None)

    item["state"] = new
    item["updated_ms"] = Decimal(str(now_ms))
    item["ttl"] = int(now_ms / 1000) + 3600
    seg_t.put_item(Item=item)


def handler(event, context):
    for rec in event.get("Records", []):
        payload = json.loads(base64.b64decode(rec["kinesis"]["data"]))
        try:
            process(payload)
        except Exception as e:  # keep the batch going; the error is in the logs
            print("ERROR", repr(e), json.dumps(payload))
    return {"ok": True}
```

Package and create:

```bash
cd lambda && zip -q ../detector.zip detector.py && cd ..
aws lambda create-function --function-name fogwarn-detector --runtime python3.12 \
  --handler detector.handler --role $LAMBDA_ROLE_ARN --zip-file fileb://detector.zip \
  --timeout 15 --memory-size 256 --tags project=fogwarn \
  --environment "Variables={SEG_TABLE=fogwarn-segment-state,ALERT_TABLE=fogwarn-alerts,AUDIT_TABLE=fogwarn-audit,BUS=fogwarn-bus}"
aws lambda wait function-active-v2 --function-name fogwarn-detector

aws lambda create-event-source-mapping --function-name fogwarn-detector \
  --event-source-arn $STREAM_ARN --starting-position LATEST \
  --batch-size 10 --maximum-batching-window-in-seconds 0
```

The role needs to be fully available; if `create-function` says it cannot assume the role, wait 15 seconds and retry. To update the code later: `zip` again and `aws lambda update-function-code --function-name fogwarn-detector --zip-file fileb://detector.zip`.

Check: publish a few test readings (Section 10 runs full scenarios), then read the logs:

```bash
aws logs tail /aws/lambda/fogwarn-detector --since 5m
```

You should see no `ERROR` lines.

---

## 9. The API Lambda and API Gateway (dashboard and driver app)

Save as `lambda/api.py`. It checks a shared demo token header on every request.

```python
import json
import os
import time
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Attr

ddb = boto3.resource("dynamodb")
alert_t = ddb.Table(os.environ["ALERT_TABLE"])
seg_t = ddb.Table(os.environ["SEG_TABLE"])
audit_t = ddb.Table(os.environ["AUDIT_TABLE"])
events = boto3.client("events")
s3 = boto3.client("s3")
BUS = os.environ.get("BUS", "fogwarn-bus")
TOKEN = os.environ["DEMO_TOKEN"]
AUDIO_BUCKET = os.environ["AUDIO_BUCKET"]
EXPIRY_MS = 5 * 60 * 1000   # approved warnings expire after 5 minutes


def enc(o):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    raise TypeError


def resp(code, body):
    return {"statusCode": code, "headers": {"content-type": "application/json"},
            "body": json.dumps(body, default=enc)}


def audit(alert_id, what, who, extra=None):
    audit_t.put_item(Item=json.loads(json.dumps({"alert_id": alert_id, "at_ms": int(time.time() * 1000),
                                                 "what": what, "who": who, "extra": extra or {}}), parse_float=Decimal))


def url(key):
    return s3.generate_presigned_url("get_object", Params={"Bucket": AUDIO_BUCKET, "Key": key}, ExpiresIn=600)


def handler(event, context):
    h = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    if h.get("x-demo-token") != TOKEN:
        return resp(401, {"error": "unauthorised"})
    method = event["requestContext"]["http"]["method"]
    path = event["rawPath"].rstrip("/")
    qs = event.get("queryStringParameters") or {}
    body = json.loads(event["body"]) if event.get("body") else {}
    now = int(time.time() * 1000)

    if method == "OPTIONS":
        return resp(200, {})

    if method == "GET" and path == "/alerts":
        items = alert_t.scan().get("Items", [])
        items.sort(key=lambda x: x.get("created_ms", 0), reverse=True)
        return resp(200, items[:50])

    if method == "GET" and path == "/segments":
        return resp(200, seg_t.scan().get("Items", []))

    if method == "POST" and path.startswith("/alerts/") and path.endswith(("/approve", "/reject")):
        alert_id = path.split("/")[2]
        action = path.rsplit("/", 1)[1]
        who = body.get("by", "operator")
        status = "APPROVED" if action == "approve" else "REJECTED"
        sets = "#s = :s, decided_ms = :t, decided_by = :b"
        vals = {":s": status, ":t": now, ":b": who, ":d": "DRAFT"}
        if action == "approve" and body.get("edited_text_en"):
            sets += ", message_en = :m"
            vals[":m"] = body["edited_text_en"]
        try:
            alert_t.update_item(Key={"alert_id": alert_id}, UpdateExpression="SET " + sets,
                                ConditionExpression="#s = :d", ExpressionAttributeNames={"#s": "status"},
                                ExpressionAttributeValues=vals)
        except Exception:
            return resp(409, {"error": "alert is not a draft"})
        audit(alert_id, action, who, {"edited": bool(body.get("edited_text_en"))})
        a = alert_t.get_item(Key={"alert_id": alert_id})["Item"]
        events.put_events(Entries=[{"EventBusName": BUS, "Source": "fogwarn.api",
                                    "DetailType": "AlertApproved" if action == "approve" else "AlertRejected",
                                    "Detail": json.dumps({"alert_id": alert_id, "segment_id": a["segment_id"],
                                                          "by": who, "simulated": True})}])
        return resp(200, a)

    # driver app: latest approved, unexpired alert for any of the given segments
    if method == "GET" and path == "/driver/alert":
        segs = [s for s in (qs.get("segments") or "").split(",") if s]
        items = alert_t.scan(FilterExpression=Attr("status").eq("APPROVED")).get("Items", [])
        items = [a for a in items if a["segment_id"] in segs and now - int(a["decided_ms"]) <= EXPIRY_MS]
        if not items:
            return resp(200, {"alert": None, "note": "no active warning (this is not an all-clear if data is stale)"})
        a = sorted(items, key=lambda x: x["decided_ms"], reverse=True)[0]
        try:   # first delivery stamp, used for the measurement
            alert_t.update_item(Key={"alert_id": a["alert_id"]}, UpdateExpression="SET delivered_ms = :t",
                                ConditionExpression="attribute_not_exists(delivered_ms)", ExpressionAttributeValues={":t": now})
            a["delivered_ms"] = now
        except Exception:
            pass
        a["audio_en_url"] = url(a["audio_en_key"])
        a["audio_hi_url"] = url(a["audio_hi_key"])
        a["expires_ms"] = int(a["decided_ms"]) + EXPIRY_MS
        return resp(200, {"alert": a})

    return resp(404, {"error": "not found"})
```

Create (choose your own demo token; **type it in your terminal, do not paste it in chat**):

```bash
export DEMO_TOKEN='choose-a-long-random-string'
cd lambda && zip -q ../api.zip api.py && cd ..
aws lambda create-function --function-name fogwarn-api --runtime python3.12 \
  --handler api.handler --role $LAMBDA_ROLE_ARN --zip-file fileb://api.zip \
  --timeout 10 --memory-size 256 --tags project=fogwarn \
  --environment "Variables={SEG_TABLE=fogwarn-segment-state,ALERT_TABLE=fogwarn-alerts,AUDIT_TABLE=fogwarn-audit,BUS=fogwarn-bus,AUDIO_BUCKET=$AUDIO_BUCKET,DEMO_TOKEN=$DEMO_TOKEN}"
aws lambda wait function-active-v2 --function-name fogwarn-api
export API_LAMBDA_ARN=$(aws lambda get-function --function-name fogwarn-api --query Configuration.FunctionArn --output text)
```

The Lambda role also needs `events:PutEvents` on the bus (already in 2.1) and read access to the audio objects (already in 2.1).

API Gateway (HTTP API with quick create):

```bash
aws apigatewayv2 create-api --name fogwarn-api --protocol-type HTTP --target $API_LAMBDA_ARN \
  --cors-configuration AllowOrigins="*",AllowMethods="GET,POST,OPTIONS",AllowHeaders="x-demo-token,content-type" \
  --tags project=fogwarn
```

The output includes `ApiId` and `ApiEndpoint`. Save them:

```bash
export API_ID=<ApiId from the output>
export API_URL=<ApiEndpoint from the output>
aws lambda add-permission --function-name fogwarn-api --statement-id apigw-invoke \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:$REGION:$ACCOUNT_ID:$API_ID/*/*"
```

Check:

```bash
curl -s -H "x-demo-token: $DEMO_TOKEN" $API_URL/alerts
curl -s -H "x-demo-token: $DEMO_TOKEN" $API_URL/segments
curl -s $API_URL/alerts      # should say unauthorised
```

### API contract for the dashboard and the driver app

| Method and path | Purpose |
|---|---|
| `GET /alerts` | Latest 50 alerts: id, segment, level, confidence, status, evidence, stamps, warning distance, messages |
| `GET /segments` | State of every road piece (state, fog score, updated time) |
| `POST /alerts/{id}/approve` body `{"by":"name","edited_text_en":"optional"}` | Approve a draft (optionally edit the English text) |
| `POST /alerts/{id}/reject` body `{"by":"name"}` | Reject a draft |
| `GET /driver/alert?segments=A1-E-111.9,A1-E-112.0` | The newest approved, unexpired warning for those segments, with temporary audio links; also stamps first delivery |

Every request needs the header `x-demo-token`. The dashboard shows data age ("updated N s ago"). When no data arrives it shows "no data", never "all clear".

---

## 10. The simulator and test scenarios

Save as `sim/simulator.py`. It publishes one reading per vehicle per second, in real time, using the narrow `fogwarn-sim` profile.

```python
import json
import sys
import time

import boto3

PROFILE_REGION = sys.argv[3] if len(sys.argv) > 3 else "ap-south-1"
ENDPOINT = sys.argv[2]               # the IoT endpoint (Section 6)
SCENARIO = sys.argv[1]               # crash | pothole | stopgo | breakdown | clear

session = boto3.Session(profile_name="fogwarn-sim", region_name=PROFILE_REGION)
iot = session.client("iot-data", endpoint_url=f"https://{ENDPOINT}")


def seg(i):
    return f"A1-E-{112.0 + 0.1 * i:.1f}"


def emit(i, vid, speed):
    now = int(time.time() * 1000)
    payload = {"segment_id": seg(i), "vehicle_id": vid, "speed_kmh": speed, "observed_ms": now}
    iot.publish(topic=f"fogwarn/readings/{seg(i)}", qos=0, payload=json.dumps(payload))
    print(seg(i), vid, speed)


def run(tracks):
    """tracks: {vehicle_id: (segment_index, [speed each second])}"""
    longest = max(len(s) for _, s in tracks.values())
    for t in range(longest):
        for vid, (i, speeds) in tracks.items():
            if t < len(speeds):
                emit(i, vid, speeds[t])
        time.sleep(1)


CRUISE = [100] * 6

SCENARIOS = {
    # a car stops dead; two more behind it collapse within 10 s -> CRITICAL alert
    "crash": {"c1": (8, CRUISE + [100, 60, 20, 0, 0, 0, 0, 0, 0, 0]),
              "c2": (8, CRUISE + [100, 100, 70, 30, 5, 0, 0, 0, 0, 0]),
              "c3": (8, CRUISE + [100, 100, 100, 80, 40, 5, 0, 0, 0, 0]),
              "f1": (3, [100] * 16)},
    # one sharp jolt, never near zero -> no alert
    "pothole": {"p1": (5, [100, 100, 100, 45, 95, 100, 100, 100, 100, 100])},
    # slow, gradual slowing and recovery -> no alert
    "stopgo": {"s1": (6, [100, 80, 60, 40, 30, 40, 60, 80, 100, 100]),
               "s2": (6, [100, 85, 65, 45, 35, 45, 65, 85, 100, 100])},
    # one car stops and stays -> lower-confidence WARNING after about 8 s
    "breakdown": {"b1": (7, [100, 100, 60, 20, 0] + [0] * 14)},
    # normal flow -> nothing
    "clear": {"n1": (2, [100] * 12), "n2": (4, [98] * 12), "n3": (6, [102] * 12)},
}

if __name__ == "__main__":
    run(SCENARIOS[SCENARIO])
```

Install and run (use the narrow profile, not the admin one):

```bash
pip install boto3
python3 sim/simulator.py crash $IOT_ENDPOINT $REGION
```

Check each scenario and what to expect (these are the five scenarios of the design pack):

| Scenario | Expected | How to check |
|---|---|---|
| `crash` | One CRITICAL draft alert on segment `A1-E-112.8` | `curl -s -H "x-demo-token: $DEMO_TOKEN" $API_URL/alerts \| jq '.[0]'` |
| `pothole` | No alert | alerts list unchanged |
| `stopgo` | No alert (at most advisory in the dashboard later) | alerts list unchanged |
| `breakdown` | One WARNING draft, confidence about 0.5 | alerts list |
| `clear` | Nothing | alerts list unchanged |

Run each several times. The segment state clears by itself after the TTL (an hour); to reset sooner, delete the row: `aws dynamodb delete-item --table-name fogwarn-segment-state --key '{"segment_id":{"S":"A1-E-112.8"}}'`.

Extra scenarios to add before the video (from the review notes): a **growing queue tail** (a second and third segment collapse a few seconds later; the warning zone must extend backwards, so extend the alert logic to re-raise for the new queue tail) and a car arriving at **100 to 120 km/h**; a **camera offline** case (no fog events for 30 s must show as unknown); **fog on camera with no traffic** (no driver warning, only a monitoring note).

Approve the alert and see it reach the driver endpoint:

```bash
ALERT=$(curl -s -H "x-demo-token: $DEMO_TOKEN" $API_URL/alerts | jq -r '.[0].alert_id')
curl -s -X POST -H "x-demo-token: $DEMO_TOKEN" -H "content-type: application/json" -d '{"by":"operator-1"}' $API_URL/alerts/$ALERT/approve | jq '.status'
curl -s -H "x-demo-token: $DEMO_TOKEN" "$API_URL/driver/alert?segments=A1-E-112.8" | jq '.alert.message_en'
```

---

## 11. Measuring the delay (the only numbers we may show)

Stamps on every alert row, all in milliseconds since 1970:
- `observed_ms`: when the simulator produced the triggering reading
- `ingested_ms`: IoT Core stamped it on arrival
- `detected_ms`: the detector raised the draft alert
- `decided_ms`: the operator approved or rejected
- `delivered_ms`: the driver endpoint first served it

Save as `sim/measure.py`:

```python
import statistics
import sys

import boto3

session = boto3.Session(profile_name=sys.argv[1] if len(sys.argv) > 1 else None, region_name=sys.argv[2] if len(sys.argv) > 2 else None)
t = session.resource("dynamodb").Table("fogwarn-alerts")
rows = [r for r in t.scan()["Items"] if "delivered_ms" in r and r.get("simulated")]

def col(f):
    return [int(f(r)) for r in rows]

stages = {
    "observed -> ingested (IoT)": col(lambda r: r["ingested_ms"] - r["observed_ms"]),
    "ingested -> detected (stream + detector)": col(lambda r: r["detected_ms"] - r["ingested_ms"]),
    "detected -> approved (human)": col(lambda r: r["decided_ms"] - r["detected_ms"]),
    "approved -> delivered (API)": col(lambda r: r["delivered_ms"] - r["decided_ms"]),
    "TOTAL observed -> delivered": col(lambda r: r["delivered_ms"] - r["observed_ms"]),
    "TOTAL without human review": col(lambda r: (r["detected_ms"] - r["observed_ms"])),
}
print(f"runs: {len(rows)}")
for name, vals in stages.items():
    if vals:
        print(f"{name:45s} median {statistics.median(vals):8.0f} ms   worst {max(vals):8.0f} ms")
```

Run with the admin profile (it reads the table): `python3 sim/measure.py fogwarn $REGION`. Do **at least 20 runs** of `crash`, approving each alert and fetching it from the driver endpoint. Report: median and worst per stage, total with and without the human step, plus false alarms per hour on the `clear`, `pothole` and `stopgo` scenarios (run them for a fixed time and count alerts), missed stops, and warning distance achieved. Label all of it **measured, in our simulator only**. The laptop clock is the reference for `observed_ms` and AWS stamps the rest, so a few hundred milliseconds of clock difference is possible; say so, or sync the laptop clock first.

---

## 12. Camera analysis (AHEAD) and optional Location Service

### 12.1 Camera analyser (runs on a laptop, like a roadside unit)

Use three prerecorded clips (your own recordings or clearly licensed footage, credited) and label them simulated. Assign each clip to a made-up segment.

```bash
pip install opencv-python-headless numpy boto3
```

Save as `sim/camera.py`:

```python
import json
import sys
import time

import boto3
import cv2
import numpy as np

CLIP, SEGMENT, ENDPOINT, REGION = sys.argv[1:5]
iot = boto3.Session(profile_name="fogwarn-sim", region_name=REGION).client("iot-data", endpoint_url=f"https://{ENDPOINT}")


def fog_score(frame):
    """Heuristic indicator from 0 to 1. NOT visibility in metres. Calibrate the constants on your own clips."""
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    contrast = float(g.std())                                  # low contrast suggests fog
    dark = cv2.erode(frame.min(axis=2), np.ones((15, 15), np.uint8))   # dark-channel statistic
    return float(np.clip(0.5 * (1 - contrast / 60.0) + 0.5 * (float(dark.mean()) / 200.0), 0, 1))


cap = cv2.VideoCapture(CLIP)
fps = cap.get(cv2.CAP_PROP_FPS) or 25
step = int(fps)                                                  # one sample per second of video
i = 0
while True:
    ok, frame = cap.read()
    if not ok:
        break
    if i % step == 0:
        now = int(time.time() * 1000)
        value = round(fog_score(cv2.resize(frame, (640, 360))), 3)
        iot.publish(topic=f"fogwarn/readings/{SEGMENT}", qos=0,
                    payload=json.dumps({"segment_id": SEGMENT, "kind": "fog_indicator", "value": value, "observed_ms": now}))
        print("fog indicator", value)
        time.sleep(1)
    i += 1
```

Run: `python3 sim/camera.py clips/foggy1.mp4 A1-E-112.8 $IOT_ENDPOINT $REGION`. The detector stores the indicator and adds it as **evidence** (and raises confidence) when a stop is detected on the same segment within 30 seconds. Vehicle counting and a movement indicator (fast, slowing, stationary) can be added with Rekognition image labels or a small detector model; report movement only as relative, never as km/h without camera calibration. A camera that stops sending data must show as "unknown" on the dashboard, not as clear.

### 12.2 Optional: Location Service geofence

If time allows, create a geofence collection (`aws location create-geofence-collection --collection-name fogwarn-zones`) and, on a confirmed alert, a geofence covering the queue tail back by the warning distance, so that vehicles entering it trigger the driver warning. First check the service exists in your region (Section 1.4). If not, the demo computes "is this vehicle within the warning distance of the queue tail" from the segment ids in the driver endpoint, and the write-up must say so. Do not claim geofencing if it is not built.

---

## 13. n8n: the live notification moment

n8n is a separate workflow tool. We use it as the **control-room notifier**: when AWS announces a danger, n8n sends a message to a Telegram group so team phones buzz in front of the judges. When the operator approves, n8n sends a second message. Check n8n's current licence terms (it uses a "fair-code" licence) before the final submission; a demo is fine, but verify.

### 13.1 Run n8n

Option A (simplest): n8n Cloud trial. Create a workflow there; its webhook URL is public already. Skip to 13.3.

Option B: local Docker plus a tunnel.

`docker-compose.yml` (keep `.env` out of git):

```yaml
services:
  n8n:
    image: docker.n8n.io/n8nio/n8n
    restart: unless-stopped
    ports:
      - "5678:5678"
    environment:
      - GENERIC_TIMEZONE=Asia/Kolkata
      - TZ=Asia/Kolkata
      - WEBHOOK_URL=${WEBHOOK_URL}
      - N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY}
    volumes:
      - n8n_data:/home/node/.n8n
volumes:
  n8n_data:
```

Make a `.env` next to it, locally:

```
WEBHOOK_URL=https://REPLACE-WITH-TUNNEL-URL/
N8N_ENCRYPTION_KEY=REPLACE-WITH-A-LONG-RANDOM-STRING
```

AWS must reach n8n over the internet, so start a tunnel (for example Cloudflare's quick tunnel):

```bash
cloudflared tunnel --url http://localhost:5678
```

It prints an `https://...trycloudflare.com` address. Put it in `.env` as `WEBHOOK_URL` (with a trailing slash), then:

```bash
docker compose up -d
```

Open `http://localhost:5678`, create the owner account, and continue. A quick-tunnel address changes every time you restart it; if it changes, update `.env`, restart n8n and update the EventBridge destination (13.4). For the final demo use a stable tunnel or n8n Cloud.

### 13.2 Telegram bot and group

1. In Telegram open `@BotFather`, send `/newbot`, follow the prompts, and copy the bot token **into n8n only** (credentials), never into chat or git.
2. Create a private group "Control room (demo)", add yourself, your teammates and the bot.
3. Find the chat id: send any message in the group, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` in your own browser (replace `<TOKEN>`, do not share the address) and read `"chat":{"id":-100...}`. Group ids are negative.

### 13.3 Build the two workflows

In n8n: **Credentials**, add "Telegram API" (paste the bot token) and "Header Auth" (name `x-fogwarn-secret`, value a long random string you choose; keep a note of it privately).

Workflow 1 "Danger confirmed":
1. **Webhook** node: HTTP method `POST`, path `fogwarn-danger`, Authentication `Header Auth` with the credential above, Respond `Immediately`.
2. **Telegram** node, operation "Send Message", chat id = your group id, text:

```
SIMULATION ONLY (Fog Crash demo)
{{ $json.body.detail.level }} on segment {{ $json.body.detail.segment_id }}
Warn drivers within {{ $json.body.detail.warning_distance_m }} m before the queue.
Confidence {{ $json.body.detail.confidence }}. Review and approve in the dashboard.
```

3. Save, then switch the workflow to **Active** (top right). A webhook only listens on its production URL (`/webhook/fogwarn-danger`) when the workflow is active; the test URL (`/webhook-test/...`) works only while you click "Listen for test event".

Workflow 2 "Alert approved": same, path `fogwarn-approved`, text:

```
SIMULATION ONLY (Fog Crash demo)
Warning approved by {{ $json.body.detail.by }} for segment {{ $json.body.detail.segment_id }}. Published to the driver app.
```

Optional import: you can import this minimal JSON for Workflow 1 (Menu, Import from file). Credentials are not included, so open each node and choose the credential; if the import complains on your n8n version, build it by hand with the steps above.

```json
{
  "name": "Danger confirmed",
  "nodes": [
    {
      "parameters": { "httpMethod": "POST", "path": "fogwarn-danger", "authentication": "headerAuth", "options": {} },
      "name": "Alert in", "type": "n8n-nodes-base.webhook", "typeVersion": 2, "position": [0, 0],
      "webhookId": "fogwarn-danger-0001"
    },
    {
      "parameters": {
        "chatId": "REPLACE_WITH_CHAT_ID",
        "text": "=SIMULATION ONLY (Fog Crash demo)\n{{ $json.body.detail.level }} on segment {{ $json.body.detail.segment_id }}\nWarn drivers within {{ $json.body.detail.warning_distance_m }} m before the queue.\nConfidence {{ $json.body.detail.confidence }}. Review and approve in the dashboard.",
        "additionalFields": {}
      },
      "name": "Tell control room", "type": "n8n-nodes-base.telegram", "typeVersion": 1.2, "position": [300, 0]
    }
  ],
  "connections": { "Alert in": { "main": [[{ "node": "Tell control room", "type": "main", "index": 0 }]] } }
}
```

Test the workflow by hand before connecting AWS (replace the URL and secret locally):

```bash
curl -X POST "https://YOUR-TUNNEL-URL/webhook/fogwarn-danger" \
  -H "x-fogwarn-secret: YOUR_SECRET" -H "content-type: application/json" \
  -d '{"detail":{"level":"CRITICAL","segment_id":"A1-E-112.8","warning_distance_m":290,"confidence":0.85}}'
```

Check: the Telegram group receives the message. Without the header it must be rejected (403).

### 13.4 Connect EventBridge to n8n

Replace the placeholders with your own values; type the secret only in your terminal.

```bash
export N8N_BASE=https://YOUR-TUNNEL-URL
export FOGWARN_SECRET='the-same-secret-as-in-n8n'

aws events create-connection --name fogwarn-n8n --authorization-type API_KEY \
  --auth-parameters "ApiKeyAuthParameters={ApiKeyName=x-fogwarn-secret,ApiKeyValue=$FOGWARN_SECRET}"
export CONN_ARN=$(aws events describe-connection --name fogwarn-n8n --query ConnectionArn --output text)

aws events create-api-destination --name fogwarn-n8n-danger --connection-arn $CONN_ARN \
  --invocation-endpoint $N8N_BASE/webhook/fogwarn-danger --http-method POST --invocation-rate-limit-per-second 5
aws events create-api-destination --name fogwarn-n8n-approved --connection-arn $CONN_ARN \
  --invocation-endpoint $N8N_BASE/webhook/fogwarn-approved --http-method POST --invocation-rate-limit-per-second 5
export DEST_DANGER_ARN=$(aws events describe-api-destination --name fogwarn-n8n-danger --query ApiDestinationArn --output text)
export DEST_APPROVED_ARN=$(aws events describe-api-destination --name fogwarn-n8n-approved --query ApiDestinationArn --output text)
```

Role that lets EventBridge call the destinations:

```bash
cat > trust-events.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Principal": { "Service": "events.amazonaws.com" }, "Action": "sts:AssumeRole" }] }
EOF
aws iam create-role --role-name fogwarn-events-role --assume-role-policy-document file://trust-events.json --tags Key=project,Value=fogwarn
cat > events-policy.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": "events:InvokeApiDestination",
                  "Resource": ["$DEST_DANGER_ARN", "$DEST_APPROVED_ARN"] }] }
EOF
aws iam put-role-policy --role-name fogwarn-events-role --policy-name fogwarn-events-inline --policy-document file://events-policy.json
export EVENTS_ROLE_ARN=$(aws iam get-role --role-name fogwarn-events-role --query Role.Arn --output text)
```

Rules and targets:

```bash
aws events put-rule --event-bus-name fogwarn-bus --name danger-to-n8n \
  --event-pattern '{"source":["fogwarn.detector"],"detail-type":["DangerConfirmed"]}'
aws events put-targets --event-bus-name fogwarn-bus --rule danger-to-n8n \
  --targets "Id=n8n-danger,Arn=$DEST_DANGER_ARN,RoleArn=$EVENTS_ROLE_ARN"

aws events put-rule --event-bus-name fogwarn-bus --name approved-to-n8n \
  --event-pattern '{"source":["fogwarn.api"],"detail-type":["AlertApproved"]}'
aws events put-targets --event-bus-name fogwarn-bus --rule approved-to-n8n \
  --targets "Id=n8n-approved,Arn=$DEST_APPROVED_ARN,RoleArn=$EVENTS_ROLE_ARN"
```

Check end to end: run `python3 sim/simulator.py crash $IOT_ENDPOINT $REGION`. About a dozen seconds in, the Telegram group should show the "Danger confirmed" message. Then approve the alert (Section 10) and the second message should arrive. If not, see Section 14.

EventBridge sends the whole event to n8n as the request body, so the fields are under `body.detail` in n8n, as used above.

### 13.5 The live demo script (for the video and the judges)

1. Phones with Telegram open on the "Control room (demo)" group, screen visible.
2. Dashboard open (alerts list), driver app open on the segment.
3. Start `crash`. Say: "Three simulated cars stop within seconds."
4. Telegram buzzes: the control-room message. Dashboard shows the draft with its evidence and the warning distance (an estimate).
5. Click approve. Second Telegram message. The driver app shows the warning and plays the Hindi and English voice.
6. Show the measured numbers slide from Section 11, labelled measured, in our simulator.
7. Close with the honest line: simulated cars and cameras; delivery through NHAI, 1033 or the national alert system is roadmap and needs agreements.

Safety: messages go only to your own team's group, every message says SIMULATION ONLY. Do not add real authorities or members of the public to the group.

---

## 14. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `AccessDenied` on a command | Wrong profile. `echo $AWS_PROFILE`; use `fogwarn` for admin work and `fogwarn-sim` for the simulator |
| Lambda "cannot assume role" | Role is new; wait 15 s and retry |
| Nothing arrives in Kinesis | Check the rule exists (`aws iot get-topic-rule ...`), the role policy (2.2), and that the topic matches `fogwarn/readings/...` (no `#` in segment ids) |
| Detector does not run | `aws lambda list-event-source-mappings --function-name fogwarn-detector` should show `Enabled`; read `aws logs tail /aws/lambda/fogwarn-detector` |
| `Float types are not supported` | Convert numbers with `Decimal` as `dec()` does; check any code you added |
| No alert on `crash` | Check the logs for `ERROR`; reset the segment row (Section 10); confirm the cars share the same segment index (8) |
| API returns 401 | Wrong or missing `x-demo-token` header |
| API returns 500 | `aws logs tail /aws/lambda/fogwarn-api` |
| Browser CORS error | The CORS settings on the API (`AllowHeaders` must include `x-demo-token` and `content-type`) |
| No Telegram message | n8n workflow not **Active**; tunnel address changed; secret header mismatch; look at EventBridge target failures and n8n Executions |
| EventBridge target fails | Role in 13.4; destination URL path; `aws logs tail /fogwarn/events` shows the events were produced |
| Polly voice error | The voice or engine is not available in the region; use `--engine standard --voice-id Aditi` |
| Bill rising | Kinesis stream left running; delete it (Section 15) |

---

## 15. Tear down (after the video and judging)

Run when finished. Many commands will report "not found" for things you did not create; that is fine.

```bash
aws lambda delete-event-source-mapping --uuid $(aws lambda list-event-source-mappings --function-name fogwarn-detector --query 'EventSourceMappings[0].UUID' --output text)
aws lambda delete-function --function-name fogwarn-detector
aws lambda delete-function --function-name fogwarn-api
aws apigatewayv2 delete-api --api-id $API_ID
aws iot delete-topic-rule --rule-name fogwarn_readings_to_kinesis
aws kinesis delete-stream --stream-name fogwarn-readings --enforce-consumer-deletion
aws events remove-targets --event-bus-name fogwarn-bus --rule danger-to-n8n --ids n8n-danger
aws events remove-targets --event-bus-name fogwarn-bus --rule approved-to-n8n --ids n8n-approved
aws events remove-targets --event-bus-name fogwarn-bus --rule all-to-log --ids log
aws events delete-rule --event-bus-name fogwarn-bus --name danger-to-n8n
aws events delete-rule --event-bus-name fogwarn-bus --name approved-to-n8n
aws events delete-rule --event-bus-name fogwarn-bus --name all-to-log
aws events delete-api-destination --name fogwarn-n8n-danger
aws events delete-api-destination --name fogwarn-n8n-approved
aws events delete-connection --name fogwarn-n8n
aws events delete-event-bus --name fogwarn-bus
aws dynamodb delete-table --table-name fogwarn-segment-state
aws dynamodb delete-table --table-name fogwarn-alerts
aws dynamodb delete-table --table-name fogwarn-audit
aws s3 rb s3://$AUDIO_BUCKET --force
aws s3 rb s3://$CLIPS_BUCKET --force
aws logs delete-log-group --log-group-name /fogwarn/events
aws logs delete-log-group --log-group-name /aws/lambda/fogwarn-detector
aws logs delete-log-group --log-group-name /aws/lambda/fogwarn-api
aws iam delete-role-policy --role-name fogwarn-lambda-role --policy-name fogwarn-inline
aws iam detach-role-policy --role-name fogwarn-lambda-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam detach-role-policy --role-name fogwarn-lambda-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaKinesisExecutionRole
aws iam delete-role --role-name fogwarn-lambda-role
aws iam delete-role-policy --role-name fogwarn-iot-role --policy-name fogwarn-iot-inline
aws iam delete-role --role-name fogwarn-iot-role
aws iam delete-role-policy --role-name fogwarn-events-role --policy-name fogwarn-events-inline
aws iam delete-role --role-name fogwarn-events-role
aws iam delete-user-policy --user-name fogwarn-sim --policy-name fogwarn-sim-inline
for k in $(aws iam list-access-keys --user-name fogwarn-sim --query 'AccessKeyMetadata[].AccessKeyId' --output text); do aws iam delete-access-key --user-name fogwarn-sim --access-key-id $k; done
aws iam delete-user --user-name fogwarn-sim
```

Then: stop n8n (`docker compose down`), delete the Telegram bot in BotFather (`/deletebot`), revoke or delete the admin access key if it was created for this project, and delete the budget last (`aws budgets delete-budget --account-id $ACCOUNT_ID --budget-name fogwarn-demo`). Finally open the AWS Billing page and confirm nothing is still running; use the tag `project=fogwarn` in the Resource Groups tag editor to find leftovers.

---

## 16. Security checklist

- No keys, tokens, certificates, webhook URLs, tunnel addresses, the demo token or the webhook secret in git. Add `.env`, `*.pem`, `*.key`, `notify.json`, `*.zip` and `audio/` to `.gitignore` before the first commit.
- The simulator uses its own publish-only user. The admin key is never used by scripts.
- S3 buckets are private; audio is served only through temporary links.
- The API requires the token; the n8n webhook requires the secret header.
- Vehicle ids are anonymous and rotating; readings expire with the TTL.
- n8n and Telegram messages go only to your own team and say SIMULATION ONLY.
- No real-world claims: delivery through NHAI, 1033, the ATMS control room, VMS or the national alert system is roadmap and needs agreements that we do not have.

## 17. Honest labels for the video and the site

- **Measured:** only the timings and counts from Section 11, from our simulator.
- **Estimated:** warning distance (3 s system delay, 1.5 s reaction, 4 m/s2 braking, 30% margin), all thresholds in the detector.
- **Simulated:** all cars, speeds, cameras, clips, segments, road names and recipients.
- Camera fog scores are indicators, not visibility in metres. Camera movement is relative, not km/h.
- Nothing here predicts or confirms accidents; a stationary cluster is an incident candidate.
- A missing or stale feed is shown as unknown, never as an all-clear.

## 18. Open items (not verified when this guide was written)

1. Every service available in the chosen region (Section 1.4), and the Polly voices there.
2. Current n8n licence terms and Telegram limits for a demo.
3. The exact function-URL or API Gateway permissions on your AWS account version (the commands above use API Gateway; if `add-permission` or quick-create fails, follow the console's "create HTTP API" wizard with the same Lambda target).
4. Whether Location Service is worth the time (Section 12.2).
5. Growing-queue logic: the detector raises one alert per transition; extending the warning zone upstream as the queue tail moves back is **not yet implemented** and must be built and tested.

---

# Part 2: keep it alive for judging, and let the judge take part

Added after the first version. Two problems: (1) we do not know **when** a judge will open the demo, and free offers end; (2) we want the judge to be **a participant**: they press a button and a labelled simulation alert lands on their own phone or inbox while they watch. Everything below uses n8n for the notification step, as decided.

## 19. Will the demo still work on judging day?

### 19.1 What the free offers really are (checked from public pages on 17 Dec 2026; re-check in your Billing console)

- **AWS:** for accounts opened after 15 July 2025, the free plan lasts up to **6 months or until the free credits (up to 200 USD) are used, whichever comes first**. When it ends the account is closed and data is kept 90 days; the plan cannot be extended. Upgrading to a paid plan keeps unused credits. The pages disagree on how long credits last (6 or 12 months), so read the expiry date shown in your Billing console. Accounts opened before that date follow the older rules.
- **The "14 days" is most likely n8n Cloud's trial.** The n8n Cloud trial is 14 days, capped at about 1,000 executions, and the instance is **deleted** when the trial ends without an upgrade (workflows can be downloaded for 90 days). n8n Cloud has no permanent free plan. The free route is **self-hosting the Community Edition**, which needs a server you keep running.
- We did **not** verify the free-tier limits of Render, Railway, Vercel or any email service. Check their current pages before relying on them.

### 19.2 Plan

1. **The recorded video is the main submission.** It must work even if every live service is off. Say in the README and on the site: "The live demo may be offline after DATE. The video shows the full flow."
2. **The live path is a bonus** and must be tiny and cheap: the AWS pipeline you already built (IoT Core, Kinesis, one Lambda, DynamoDB, EventBridge) plus one n8n workflow. At demo volume this costs very little, so it fits inside the AWS credits for the first months. Re-check your own bill.
3. **Do not host n8n on a laptop for judging.** It goes offline when the laptop sleeps and the tunnel address changes, which breaks the EventBridge destination. Pick one:
   - n8n Cloud (the 14-day trial covers a short judging window; the instance is deleted afterwards; check the dates against the submission deadline and judging dates);
   - a small always-on server you control with Docker (a cloud VM, or a container platform; check current prices and free limits first; use a stable domain or tunnel);
   - the same AWS account on a small instance (counts against your credits).
   Whatever you choose, give n8n a **stable public URL** and put that in the EventBridge destination (Section 13.4).
4. **Protect the budget.** Keep the budget alarm from Section 1.5. Set a concurrency cap on the demo Lambda (Section 20.3). Keep the 1-hour DynamoDB TTL.
5. **Switch off cleanly.** After judging, run Section 15. A "kill switch" is simply disabling the n8n workflow or the EventBridge rules; the page then shows "live demo is offline, watch the video".
6. **A second chance:** if a judge asks for a live run after your free period ended, create a fresh AWS account and repeat Sections 1 to 13 (about half a day, because the scripts are the same). Keep the commands in this file current so that is possible.

## 20. The judge takes part: "Try it live"

### 20.1 What the judge sees

1. On the site, a box "Try it live". The judge chooses **Telegram** (recommended) or **email**.
2. Telegram: the page shows a button and QR code for `https://t.me/<YOUR_BOT_NAME>?start=<run_id>` (the page makes a random `run_id`, 8 lowercase letters or digits). Tapping it opens the bot; the bot replies "Connected. Go back to the page and press Simulate."
   Email: the judge types an address and ticks "Send me one simulated alert" (consent).
3. The judge presses **Simulate fog crash**.
4. Within about 15 to 25 seconds (the simulated cars have to collapse and the detector has to confirm), their phone or inbox shows: "SIMULATION ONLY. Control room alert: CRITICAL on segment..., warn drivers within about 290 m." A moment later: "Warning published to drivers (demo auto-approve)."
5. The page shows the same live state from the API (the alert, the warning distance, the evidence, the delay stamps).

Why Telegram first: no spam folder, no sender reputation, instant buzz, and no email address needs to be stored. Email works too but can land in spam (tell the judge to check) and depends on your mail sender (below).

### 20.2 Honest design rules for this feature

- Every message says **SIMULATION ONLY** and uses one fixed template. The judge cannot put their own text in it.
- The alert is produced by the real pipeline on **simulated cars** with a unique made-up segment `DEMO-<run_id>-E-1`. For demo runs only, the alert is auto-approved so the judge sees the second message; a real operator still approves in the dashboard, and the page says "demo auto-approve".
- The judge's email or Telegram chat id is kept **only inside n8n**, only for one hour, and used only for that run. Show a one-line notice on the form ("used once to send you this demo message, then deleted"). Never log it. Never send it to AWS.
- Abuse protection (the form is public): rate-limit per address (for example one run per address per 30 minutes) and overall (for example 30 runs per hour), a hidden honeypot field that must stay empty, email format check, consent checkbox, and optionally a Cloudflare Turnstile check through an HTTP Request node. The AWS API is never exposed to the page for this: the page only calls the n8n webhook, and n8n calls AWS with the token.
- No claim that this reaches real authorities, real drivers or a telecom channel.

### 20.3 Backend pieces on AWS

**(a) A demo Lambda** that plays the crash scenario for one run on its own segment, in real time. Save as `lambda/demo.py`:

```python
import json
import os
import time

import boto3

iot = boto3.client("iot-data", endpoint_url=os.environ["IOT_ENDPOINT_URL"])


def publish(seg, vid, speed):
    iot.publish(topic=f"fogwarn/readings/{seg}", qos=0, payload=json.dumps(
        {"segment_id": seg, "vehicle_id": vid, "speed_kmh": speed, "observed_ms": int(time.time() * 1000)}))


def handler(event, context):
    run = event["run_id"]
    seg = f"DEMO-{run}-E-1"
    cruise = [100] * 4
    tracks = {
        "c1": cruise + [100, 60, 20, 0, 0, 0, 0, 0],
        "c2": cruise + [100, 100, 70, 30, 5, 0, 0, 0],
        "c3": cruise + [100, 100, 100, 80, 40, 5, 0, 0],
    }
    for t in range(max(len(s) for s in tracks.values())):
        for vid, speeds in tracks.items():
            if t < len(speeds):
                publish(seg, f"{run}-{vid}", speeds[t])
        time.sleep(1)
    return {"ok": True, "segment_id": seg}
```

Create it, give it permission to publish and to be invoked, and cap its concurrency:

```bash
cat > demo-policy.json <<EOF
{ "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "iot:Publish",
      "Resource": "arn:aws:iot:$REGION:$ACCOUNT_ID:topic/fogwarn/readings/DEMO-*" },
    { "Effect": "Allow", "Action": "iot:Connect", "Resource": "*" },
    { "Effect": "Allow", "Action": "lambda:InvokeFunction",
      "Resource": "arn:aws:lambda:$REGION:$ACCOUNT_ID:function:fogwarn-demo" }
  ] }
EOF
aws iam put-role-policy --role-name fogwarn-lambda-role --policy-name fogwarn-demo-inline --policy-document file://demo-policy.json

cd lambda && zip -q ../demo.zip demo.py && cd ..
aws lambda create-function --function-name fogwarn-demo --runtime python3.12 \
  --handler demo.handler --role $LAMBDA_ROLE_ARN --zip-file fileb://demo.zip \
  --timeout 40 --memory-size 128 --tags project=fogwarn \
  --environment "Variables={IOT_ENDPOINT_URL=https://$IOT_ENDPOINT}"
aws lambda wait function-active-v2 --function-name fogwarn-demo
aws lambda put-function-concurrency --function-name fogwarn-demo --reserved-concurrent-executions 3
```

(If your account has too little unreserved concurrency to set a reservation, skip the last line and rely on the n8n rate limits.) The three-run cap stops a flood from costing money.

**(b) A new route in the API Lambda** (`lambda/api.py`). Add `import re` at the top and, before the final `return resp(404, ...)`:

```python
    if method == "POST" and path == "/demo/run":
        run = str(body.get("run_id", ""))
        if not re.fullmatch(r"[a-z0-9]{6,12}", run):
            return resp(400, {"error": "bad run id"})
        boto3.client("lambda").invoke(FunctionName="fogwarn-demo", InvocationType="Event",
                                      Payload=json.dumps({"run_id": run}).encode())
        return resp(202, {"run_id": run, "segment_id": f"DEMO-{run}-E-1"})
```

Update it: `cd lambda && zip -q ../api.zip api.py && cd .. && aws lambda update-function-code --function-name fogwarn-api --zip-file fileb://api.zip`.

**(c) Demo auto-approve in the detector** (`lambda/detector.py`). In `raise_alert`, right after `alert_t.put_item(Item=dec(row))` and the audit line, add:

```python
    if seg.startswith("DEMO-"):
        t2 = int(time.time() * 1000)
        alert_t.update_item(Key={"alert_id": alert_id},
                            UpdateExpression="SET #s = :a, decided_ms = :t, decided_by = :b",
                            ExpressionAttributeNames={"#s": "status"},
                            ExpressionAttributeValues={":a": "APPROVED", ":t": t2, ":b": "demo auto-approve"})
        audit(alert_id, "auto_approved_demo", "demo-auto")
        events.put_events(Entries=[{"EventBusName": BUS, "Source": "fogwarn.api", "DetailType": "AlertApproved",
                                    "Detail": json.dumps({"alert_id": alert_id, "segment_id": seg,
                                                          "by": "demo auto-approve", "simulated": True})}])
```

Update the code the same way as before. Never enable auto-approve for non-`DEMO-` segments.

Check: `aws lambda invoke --function-name fogwarn-demo --cli-binary-format raw-in-base64-out --payload '{"run_id":"test0001"}' out.json` (it takes about 12 seconds), then `curl -s -H "x-demo-token: $DEMO_TOKEN" $API_URL/alerts | jq '.[0] | {segment_id, status, decided_by}'` should show a `DEMO-test0001-E-1` alert already `APPROVED` by `demo auto-approve`.

### 20.4 n8n: one workflow, several triggers

Static data in n8n belongs to **one workflow**, so put the judge flow and the alert delivery in the **same workflow**, called "Fogwarn live". It has these entry points (each is a trigger node):

1. **Webhook** `fogwarn-judge-link` (POST): the page sends `{run_id, channel:"email", email, consent, website}` where `website` is the honeypot. Telegram users skip this and use the bot link.
2. **Telegram Trigger** (message): fires when someone sends the bot `/start <run_id>`.
3. **Webhook** `fogwarn-judge-run` (POST): the page sends `{run_id}` when the judge presses Simulate.
4. **Webhook** `fogwarn-danger` (POST, secret header): the EventBridge destination for "DangerConfirmed" (from Section 13).
5. **Webhook** `fogwarn-approved` (POST, secret header): the EventBridge destination for "AlertApproved".

Keep the **control-room group message** for every event as before (judges also see the team phones if you want). The judge delivery is an extra branch.

**Entry 1, register an email** (Code node, JavaScript). Output `{ok:false, code}` or `{ok:true}`:

```javascript
const sd = $getWorkflowStaticData('global');
sd.runs = sd.runs || {};
sd.starts = sd.starts || [];
const now = Date.now();
for (const k of Object.keys(sd.runs)) if (now - sd.runs[k].at > 3600e3) delete sd.runs[k];   // forget after 1 hour
sd.starts = sd.starts.filter(t => now - t < 3600e3);
const b = $json.body || {};
const email = String(b.email || '').trim().toLowerCase();
const okFormat = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
const run = String(b.run_id || '');
if (b.website) return [{ json: { ok: false, code: 400 } }];                    // honeypot filled: a bot
if (!b.consent || !okFormat || !/^[a-z0-9]{6,12}$/.test(run)) return [{ json: { ok: false, code: 400 } }];
const recent = Object.values(sd.runs).some(r => r.email === email && now - r.at < 1800e3);
if (recent || sd.starts.length >= 30) return [{ json: { ok: false, code: 429 } }];
sd.runs[run] = { email, at: now };
return [{ json: { ok: true } }];
```

Then **Respond to Webhook**: 200 `{"ok":true}` or the code and `{"ok":false}`. Do not echo the address back.

**Entry 2, register a Telegram chat** (Telegram Trigger, then a Code node):

```javascript
const sd = $getWorkflowStaticData('global');
sd.runs = sd.runs || {};
const m = $json.message || {};
const text = String(m.text || '');
const run = (text.split(' ')[1] || '');
if (!/^[a-z0-9]{6,12}$/.test(run) || !m.chat) return [];
sd.runs[run] = { chat_id: m.chat.id, at: Date.now() };
return [{ json: { chat_id: m.chat.id } }];
```

Then a Telegram node "Send Message" to `{{ $json.chat_id }}`: "Connected to the Fog Crash demo (SIMULATION ONLY). Go back to the page and press Simulate."

Only one Telegram Trigger can listen per bot, and n8n sets the bot webhook itself; do not also poll the bot elsewhere.

**Entry 3, start the simulation** (Code node, then HTTP Request, then Respond):

```javascript
const sd = $getWorkflowStaticData('global');
sd.runs = sd.runs || {};
sd.starts = sd.starts || [];
const now = Date.now();
const run = String(($json.body || {}).run_id || '');
if (!sd.runs[run]) return [{ json: { ok: false, code: 404 } }];   // nobody registered for this run
if (sd.starts.length >= 30) return [{ json: { ok: false, code: 429 } }];
sd.starts.push(now);
return [{ json: { ok: true, run_id: run } }];
```

IF `ok` is true: **HTTP Request** node, POST `API_URL/demo/run` (use your real API address), header `x-demo-token` from an n8n **Header Auth credential** (never typed into the node), JSON body `{"run_id":"{{ $json.run_id }}"}`. Then Respond 200 `{"ok":true,"segment_id":"DEMO-<run_id>-E-1"}`. Otherwise respond with the error code.

**Entries 4 and 5, deliver to the judge.** After the existing group message, add a Code node:

```javascript
const sd = $getWorkflowStaticData('global');
const d = ($json.body || {}).detail || {};
const m = /^DEMO-([a-z0-9]{6,12})-E-1$/.exec(d.segment_id || '');
const r = m && sd.runs ? sd.runs[m[1]] : null;
if (!r) return [];                                   // not a judge run: nothing more to send
return [{ json: { chat_id: r.chat_id || null, email: r.email || null, detail: d } }];
```

Then two branches (IF `chat_id` exists, IF `email` exists):
- **Telegram** node to `{{ $json.chat_id }}`:
  - danger: `SIMULATION ONLY (Fog Crash demo). Control room alert: {{ $json.detail.level }} on segment {{ $json.detail.segment_id }}. Warn drivers within about {{ $json.detail.warning_distance_m }} m before the queue. All cars here are simulated.`
  - approved: `SIMULATION ONLY. Warning published to drivers (demo auto-approve; in a real system an operator approves). Stopped traffic ahead. Slow down now.`
- **Send Email** node (SMTP) or **Gmail** node to `{{ $json.email }}`, subject `SIMULATION: Fog Crash demo alert`, the same text, and a footer line "You asked for this one demo message. Your address is deleted within an hour."

Because the danger and approved webhooks are different entries, use two separate Telegram/Email node pairs, one for each text.

### 20.5 Email sender options (check current limits first)

- **n8n Gmail node (OAuth) or Send Email (SMTP) with a dedicated sender address:** quickest to set up; daily sending limits and spam-folder risk apply (check the provider's current limits); fine for a few judges.
- **Amazon SES:** **not suitable for arbitrary judges' addresses at first.** In the SES sandbox it only sends to **verified** addresses, and production access is a request that AWS reviews (an initial answer within about 24 hours, approval not guaranteed, and it is per region). Verify your sender (ideally a domain), request production access **well before** submission if you want to use it, and send from the same region where you verified.
- **Telegram:** recommended; no sandbox, no spam folder.

### 20.6 Website contract (for the person building the page)

- Generate `run_id` in the browser: 8 characters from `a-z0-9`.
- Telegram: show the link/QR `https://t.me/<BOT>?start=<run_id>`. Email: `POST N8N_BASE/webhook/fogwarn-judge-link` with `{run_id, channel:"email", email, consent:true, website:""}` (leave `website` empty; hide it from people).
- Button "Simulate fog crash": `POST N8N_BASE/webhook/fogwarn-judge-run` with `{run_id}`. Show "Running a simulated crash. Your alert arrives in about 20 seconds." On 404 say "Connect Telegram or enter your email first"; on 429 say "Please try again in a few minutes".
- Show the live state: poll `GET API_URL/driver/alert?segments=DEMO-<run_id>-E-1` every 2 seconds (this endpoint needs the demo token, so for the public page add a **separate read-only route** that returns only `DEMO-` alerts without a token, or have n8n proxy it; do not put the admin token in the page).
- The page must say: "Simulated cars and roads. Nothing here reaches real drivers or authorities."
- The n8n webhook's allowed origin (CORS) should be your site only (the Webhook node has an "Allowed Origins" option).

### 20.7 Test before you rely on it

1. Telegram: open the link on your phone, press Simulate on the page, and time how long until the first message (this time is **not** the system delay, it includes the simulated cars driving for several seconds).
2. Email: use a throw-away address; check the spam folder.
3. Press Simulate twice quickly: the second must be refused (429).
4. Fill the honeypot field: must be refused (400).
5. Wait one hour: confirm the run is forgotten (a Simulate for that run returns 404).
6. Turn off n8n: the page shows "live demo offline, watch the video", and nothing breaks.

## 21. Added to the security checklist

- n8n webhooks for the judge flow are public: the only protection is validation, rate limits, a fixed template and the honeypot; there is no way to send free text.
- The demo token and the n8n header secret stay in credentials, never in the page or in git.
- Store judges' contact data only in n8n static data for one hour. Delete it when judging ends (deactivate and clear the workflow's static data by duplicating the workflow without data, or delete the workflow).
- Tell the judge what the address is used for, in one line, on the form.

## 22. Added open items

1. Free limits for the chosen n8n host, Gmail or SMTP sending, and any container platform (not verified here).
2. Whether the n8n version you use supports the Telegram Trigger, multiple webhook triggers in one workflow and static data as described; if not, rebuild the same logic in the nearest equivalent nodes.
3. A public read-only route for demo alerts (Section 20.6) must be added to `api.py` with a strict `DEMO-` filter before the page can poll live state.
4. Choose the stable n8n URL and update the EventBridge destinations (Section 13.4) to it.
