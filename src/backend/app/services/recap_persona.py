import json

from app.schemas.recap import GeneratedWriterPersona
from app.services._groq import _GroqJSONClient


class RecapPersonaGenerator:
    def __init__(self, client=None):
        self.client = _GroqJSONClient(client=client)

    def generate(self, year: int, category_percentages: dict[str, int]) -> GeneratedWriterPersona:
        payload = json.dumps({"year": year, "category_percentages": category_percentages}, sort_keys=True)
        return self.client.generate(
            payload,
            system_prompt="Write a short, warm writer persona title and description from aggregate category percentages. Return plain JSON with title and description.",
            response_model=GeneratedWriterPersona,
            max_completion_tokens=180,
        )
