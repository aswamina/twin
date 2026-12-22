# Twin

An AI digital twin: a chat page where visitors can talk to an AI version of you. It answers in your voice, using your summary, facts, LinkedIn profile and style notes as context.

- **Frontend:** Next.js 16, React 19 and Tailwind CSS 4, built as a static site
- **Backend:** FastAPI on Python 3.12, using OpenAI's `gpt-4o-mini`
- **Hosting:** CloudFront for the frontend, and AWS Lambda behind API Gateway for the backend

## How it works

```mermaid
flowchart LR
    Browser -->|loads the page| CloudFront
    CloudFront --> Site[Static site]
    Browser -->|POST /chat| Gateway[API Gateway]
    Gateway --> Lambda[FastAPI on Lambda]
    Lambda --> OpenAI
    Lambda <-->|conversation history| S3
```

The backend builds a system prompt from the files in `backend/data/`, adds the last 10 messages of the conversation, and sends both to OpenAI. Each conversation is saved as one JSON file named after its session ID, in `memory/` locally or in an S3 bucket on AWS.

## Project structure

```
twin/
├── backend/
│   ├── server.py           # FastAPI app: chat endpoint and conversation storage
│   ├── context.py          # Builds the system prompt
│   ├── resources.py        # Loads the files in data/
│   ├── data/               # Who the twin is: summary, style, facts, LinkedIn PDF
│   ├── lambda_handler.py   # Lambda entry point
│   └── deploy.py           # Builds lambda-deployment.zip
├── frontend/
│   ├── app/                # Page, layout and global styles
│   ├── components/twin.tsx # Chat interface
│   └── next.config.ts      # Static export settings
└── memory/                 # Local conversations, created at runtime (not in git)
```

## Run it locally

You need [uv](https://docs.astral.sh/uv/), Node.js 20.9 or later, and an OpenAI API key.

**1. Start the backend.** Create `backend/.env`:

```
OPENAI_API_KEY=your-key
CORS_ORIGINS=http://localhost:3000
```

Then run it from the `backend` folder, because it loads `data/` by relative path:

```bash
cd backend
uv run server.py
```

The API runs at http://localhost:8000, with interactive docs at http://localhost:8000/docs.

**2. Start the frontend** in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

## Make it your own

Replace the files in `backend/data/`:

| File | Contents |
| --- | --- |
| `facts.json` | Structured facts. `full_name` and `name` are required; the rest is up to you. |
| `summary.txt` | A short summary of your background |
| `style.txt` | Notes on how you communicate |
| `linkedin.pdf` | Your LinkedIn profile saved as a PDF (optional) |

Everything in these files goes into the prompt, so the twin may repeat any of it to a visitor. Leave out anything you wouldn't publish. To change how the twin behaves, edit the prompt in `backend/context.py`.

## Configuration

**Backend:** set these in `backend/.env` locally, or as environment variables on the Lambda function.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | none (required) | OpenAI API key |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated origins allowed to call the API |
| `USE_S3` | `false` | Set to `true` to store conversations in S3 |
| `S3_BUCKET` | none | Bucket for conversations, required when `USE_S3` is `true` |
| `MEMORY_DIR` | `../memory` | Folder for conversations when S3 is off |

**Frontend:** `NEXT_PUBLIC_API_URL` is the backend's URL, without a trailing slash. It defaults to `http://localhost:8000`. `npm run build` reads it from `frontend/.env.production` and writes it into the built site, so rebuild after changing it. It is visible to anyone who opens the site, so never put a secret in a `NEXT_PUBLIC_` variable.

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | API information and storage type |
| `GET` | `/health` | Health check |
| `POST` | `/chat` | Send a message and get a reply |
| `GET` | `/conversation/{session_id}` | Get a saved conversation |

`POST /chat` takes a `message` and an optional `session_id`. Send back the `session_id` from the first reply to continue the same conversation:

```bash
curl -X POST http://localhost:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "What do you do?"}'
```

The API has no authentication, so anyone with its URL can send messages that use your OpenAI credit.

## Deploy to AWS

These steps update an existing setup. The AWS resources themselves are not defined in this repo.

### Backend

With Docker running, build the package:

```bash
cd backend
uv run deploy.py
```

This creates `lambda-deployment.zip`, which you then upload to the Lambda function. The function needs:

- **Runtime:** Python 3.12 on x86_64
- **Handler:** `lambda_handler.handler`
- **Timeout:** longer than the 3-second default, for example 30 seconds, to allow for OpenAI's response time
- **Environment variables:** `OPENAI_API_KEY`, `CORS_ORIGINS` set to the CloudFront URL, `USE_S3=true` and `S3_BUCKET`
- **Permissions:** `s3:GetObject` and `s3:PutObject` on the bucket's objects, and `s3:ListBucket` on the bucket. Without `s3:ListBucket`, S3 reports a missing conversation as access denied and the request fails.

### Frontend

Set `NEXT_PUBLIC_API_URL` in `frontend/.env.production` to the API Gateway URL, then build:

```bash
cd frontend
npm run build
```

Upload the contents of `frontend/out/` to the storage that CloudFront serves, then invalidate the CloudFront cache so visitors get the new version.
