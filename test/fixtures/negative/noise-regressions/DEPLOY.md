# Deploying next to Claude
Batch registration must complete before the sandbox is removed.
## Helm Auto-Registration
Credentials rotation is handled by the secrets manager (AWS Secrets Manager rotation, IAM tokens) and never hits a rate limit.
# Tuning
Reduce concurrent requests to avoid rate limits when talking to Claude.
