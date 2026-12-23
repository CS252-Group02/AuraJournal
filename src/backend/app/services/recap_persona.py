import json

from app.schemas.recap import GeneratedWriterPersona
from app.services._groq import _GroqJSONClient

WRITER_PERSONA_PROMPT_VERSION = 3
WRITER_PERSONA_SYSTEM_PROMPT = """Write a warm, specific portrait of the kind of person and writer suggested by the supplied JSON year and aggregate category percentages.

Return exactly one JSON object with title and description. Use second person and
write a description of 2–3 sentences, about 40–55 words. Tell the reader what
their journaling patterns suggest about the person they were this year. Describe
broad tendencies with careful language, such as "your pages suggest"; do not
present a writing pattern as certainty about their whole personality. Let the
category mix shape the portrait without listing category names or percentages.
Use only what the aggregate shares support. Do not invent events, people,
motivations, emotions, diagnoses, or other personal facts. Do not give advice,
ask questions, judge the writer, or claim to have read journal entries. Use plain
text without Markdown. Keep the title concise and specific.
"""


def writer_persona_cache_signature(distribution_signature: str) -> str:
    return f"{distribution_signature}:writer-v{WRITER_PERSONA_PROMPT_VERSION}"


class RecapPersonaGenerator:
    def __init__(self, client=None):
        self.client = _GroqJSONClient(client=client)

    def generate(self, year: int, category_percentages: dict[str, int]) -> GeneratedWriterPersona:
        payload = json.dumps({"year": year, "category_percentages": category_percentages}, sort_keys=True)
        return self.client.generate(
            payload,
            system_prompt=WRITER_PERSONA_SYSTEM_PROMPT,
            response_model=GeneratedWriterPersona,
            max_completion_tokens=320,
        )
