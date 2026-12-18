import requests
SESSION = "sk-ant-sid01-EXAMPLEONLY"
def list_chats(org):
    url = f"https://claude.ai/api/organizations/{org}/chat_conversations"
    return requests.get(url, cookies={"sessionKey": SESSION}).json()
