# Bulk account creation for the Anthropic console.
def create(n):
    return [f"user{i}" for i in range(n)]
