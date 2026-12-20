#!/usr/bin/env bash
# Builds SYGNAL's AWS side in your own account. Run in AWS CloudShell, in a folder that has index.mjs.
set -euo pipefail
export AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1 AWS_PAGER=""
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
FN=sygnal-detector TABLE=sygnal-alerts ROLE=sygnal-detector-role USER_NAME=sygnal-recorder
FN_ARN="arn:aws:lambda:$AWS_REGION:$ACCOUNT:function:$FN"

echo "1/4 table"
aws dynamodb create-table --table-name $TABLE --billing-mode PAY_PER_REQUEST \
  --attribute-definitions AttributeName=segmentId,AttributeType=S \
  --key-schema AttributeName=segmentId,KeyType=HASH >/dev/null
aws dynamodb wait table-exists --table-name $TABLE
aws dynamodb update-time-to-live --table-name $TABLE \
  --time-to-live-specification Enabled=true,AttributeName=expiresAt >/dev/null

echo "2/4 role for the detector"
aws iam create-role --role-name $ROLE --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
aws iam attach-role-policy --role-name $ROLE \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam put-role-policy --role-name $ROLE --policy-name alerts --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"dynamodb:PutItem\",\"Resource\":\"arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/$TABLE\"}]}"
sleep 15  # a new role takes a moment to be usable

echo "3/4 detector"
rm -f fn.zip && zip -q fn.zip index.mjs
aws lambda create-function --function-name $FN --runtime nodejs22.x --handler index.handler \
  --memory-size 512 --timeout 15 --zip-file fileb://fn.zip \
  --role "arn:aws:iam::$ACCOUNT:role/$ROLE" >/dev/null
aws lambda wait function-active-v2 --function-name $FN

echo "4/4 user the app signs in as"
aws iam create-user --user-name $USER_NAME >/dev/null
aws iam put-user-policy --user-name $USER_NAME --policy-name sygnal-app --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"lambda:InvokeFunction\",\"Resource\":\"$FN_ARN\"},{\"Effect\":\"Allow\",\"Action\":\"polly:SynthesizeSpeech\",\"Resource\":\"*\"}]}"

echo "Done. Now create an access key for the user $USER_NAME in the IAM console."
