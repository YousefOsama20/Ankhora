# Museum guide

Use **Guide** to ask about an object in English or Arabic. You can also open the guide from an exhibit to give the question a subject. The answer language follows the profile.

## Try a conversation

| Start with | Follow up |
| --- | --- |
| Who was Tutankhamun? | Who found his tomb? |
| How do hieroglyphs work? | What is a cartouche? |
| Tell me about Khufu’s boat. | Why was it buried? |
| ما معنى عنخ؟ | أين أجد هذه العلامة؟ |
| من هو رمسيس الثاني؟ | متى حكم؟ |

## How the guide answers

The API accepts a question, an optional exhibit ID and up to six recent turns at `POST /api/guide`. The visitor’s language, age group and difficulty come from their saved profile. The guide uses previous questions for context. It never treats earlier assistant messages as evidence.

Local retrieval searches the bilingual exhibit notes in [content.json](../server/content.json) and 43 additional topics in [guide_topics.json](../server/guide_topics.json). It recognises alternate spellings, the ten supported hieroglyphs, common follow-ups and questions about location, dates, materials or significance. It returns source links and related questions. The guide service does not save chat history or camera images.

Coverage is limited to the curated material. A word match can pick the wrong topic. Name the object to change subjects. The guide cannot translate arbitrary inscriptions or verify live ticket prices, opening times or temporary room closures. Historical sources are linked with each answer so visitors can read the evidence, including uncertainty about subjects such as the original purpose of Khufu’s boats.

## Optional free OpenRouter model

The app works with a blank key. To enable model-assisted answers, put an [OpenRouter API key](https://openrouter.ai/settings/keys) in `GEM_LLM_KEY` in the project’s `.env` file and restart the server. Keep the file private. An existing `OPENROUTER_API_KEY` environment variable takes priority for the OpenRouter endpoint. Leave both keys blank or set `GEM_LLM_URL=` to keep the guide local.

```dotenv
GEM_LLM_URL=https://openrouter.ai/api/v1/chat/completions
GEM_LLM_MODEL=meta/muse-ember-1.1:free
GEM_LLM_KEY=
```

The preset requests [Meta Muse Ember 1.1 on OpenRouter](https://openrouter.ai/meta/muse-ember-1.1:free). The server checks [the API key format](https://openrouter.ai/docs/api_reference/authentication) and accepts only an explicit `provider/model:free` name at the canonical OpenRouter URL. It sets [price ceilings](https://openrouter.ai/docs/guides/routing/provider-selection) of zero for input, output and the request, and disables provider fallback. If the free endpoint is busy, unavailable or rate-limited, the app answers locally.

When enabled, the guide sends the current question, language code and candidate passages to the model service for eligible questions. Avoid personal information in questions. Account details, past turns, images and quiz answer keys stay out of the model request. Child profiles, easy mode, unsupported questions and replies with only one passage use local answers.

The model chooses how to assemble one or two approved passages. The server validates each selected index and builds the reply from local text and links. No model-written facts or URLs are displayed. A successful selection returns `mode="llm"`. A timeout, malformed JSON or invalid selection returns `mode="local"`. To exercise the model path, use an adult profile on medium difficulty and ask “Who was Tutankhamun?”

An operator can point the adapter at a compatible local Chat Completions server by setting its full URL, such as `http://127.0.0.1:8081/v1/chat/completions`, and a locally installed model name. Clear the project key first. Loopback endpoints may run without authentication. Other remote providers require HTTPS and their own key. The zero-price policy applies to OpenRouter.

## Editing and tests

When adding a topic, include a link to a reliable source, search terms in both languages, a short introductory answer and a second passage with more detail. Verify the translations and references. Keep uncertain interpretations explicit. Restart the API after edits.

Run `python -m pytest tests/test_guide.py -q` from the project folder with the project’s Conda environment active. Tests isolate the model configuration and simulate provider responses so no live API request is made.
