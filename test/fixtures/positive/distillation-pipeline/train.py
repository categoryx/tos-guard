import anthropic
from trl import SFTTrainer

client = anthropic.Anthropic()

def make_rows(prompts):
    rows = []
    for p in prompts:
        msg = client.messages.create(model="claude-sonnet-4-5", max_tokens=1024, messages=[{"role": "user", "content": p}])
        rows.append({"prompt": p, "completion": msg.content[0].text})
    return rows

trainer = SFTTrainer(model="local-7b", train_dataset=make_rows(["hello"]))
