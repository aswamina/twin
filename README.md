# Twin

An AI digital twin: a chat page where visitors can talk to an AI version of you. It answers in your voice, using your summary, facts, LinkedIn profile and style notes as context.

- **Frontend:** Next.js 16, React 19 and Tailwind CSS 4, built as a static site
- **Backend:** FastAPI on Python 3.12, using OpenAI (`gpt-4o-mini` by default) or Amazon Bedrock (Nova 2 Lite by default)
- **Hosting:** S3 and CloudFront for the frontend, and AWS Lambda behind API Gateway for the backend
- **Infrastructure:** Terraform, with separate `dev`, `test` and `prod` environments
- **Deployment:** GitHub Actions, which signs in to AWS without stored keys

## How it works

```mermaid
flowchart LR
    Browser -->|loads the page| CloudFront
    CloudFront --> Site[Static site]
    Browser -->|POST /chat| Gateway[API Gateway]
    Gateway --> Lambda[FastAPI on Lambda]
    Lambda --> Model[OpenAI or Bedrock]
    Lambda <-->|conversation history| S3
```

The backend builds a system prompt from the files in `backend/data/`, adds recent messages from the conversation (the last 10 for OpenAI, 50 for Bedrock), and sends both to the provider set in `AI_PROVIDER`. Each conversation is saved as one JSON file named after its session ID, in `memory/` locally or in an S3 bucket on AWS.

## Project structure

```
twin/
├── .github/workflows/      # Deploy and destroy workflows
├── backend/
│   ├── server.py           # FastAPI app: chat endpoint and conversation storage
│   ├── context.py          # Builds the system prompt
│   ├── resources.py        # Loads the files in data/
│   ├── data/               # Who the twin is: summary, style, facts, LinkedIn PDF
│   ├── lambda_handler.py   # Lambda entry point
│   └── deploy.py           # Builds lambda-deployment.zip
├── frontend/
│   ├── app/                # Page, layout and global styles
│   ├── components/         # Chat interface and visitor picture upload
│   ├── public/avatar.png   # The twin's picture (optional)
│   └── next.config.ts      # Static export settings
├── scripts/                # deploy.sh and destroy.sh, used locally and by the workflows
├── terraform/              # The app's AWS resources, one workspace per environment
├── terraform-state/        # One-time setup: S3 bucket for Terraform state
├── terraform-github/       # One-time setup: IAM role for GitHub Actions
└── memory/                 # Local conversations, created at runtime (not in git)
```

## Run it locally

You need [uv](https://docs.astral.sh/uv/), Node.js 20.9 or later, and an OpenAI API key (or AWS credentials, to use Bedrock).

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

To give the twin a picture, save a square image as `frontend/public/avatar.png`. The name and introduction on the page are in `frontend/app/page.tsx`, `frontend/app/layout.tsx` and `frontend/components/twin.tsx`. Visitors can add their own picture from the chat header; it stays in their browser.

Everything in the `data/` files goes into the prompt, so the twin may repeat any of it to a visitor. Leave out anything you wouldn't publish. To change how the twin behaves, edit the prompt in `backend/context.py`.

## Configuration

**Backend:** set these in `backend/.env` locally. On AWS, `terraform/lambda.tf` sets them on the Lambda function and selects Bedrock.

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_PROVIDER` | `openai` | `openai` or `bedrock` |
| `OPENAI_API_KEY` | none | OpenAI API key, required when `AI_PROVIDER` is `openai` |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model |
| `BEDROCK_MODEL_ID` | `global.amazon.nova-2-lite-v1:0` | Bedrock model or inference profile ID |
| `DEFAULT_AWS_REGION` | `us-east-1` | Region for Bedrock calls |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated origins allowed to call the API |
| `USE_S3` | `false` | Set to `true` to store conversations in S3 |
| `S3_BUCKET` | none | Bucket for conversations, required when `USE_S3` is `true` |
| `MEMORY_DIR` | `../memory` | Folder for conversations when S3 is off |

**Frontend:** `NEXT_PUBLIC_API_URL` is the backend's URL, without a trailing slash. It defaults to `http://localhost:8000`. `npm run build` reads it from `frontend/.env.production`, which `scripts/deploy.sh` creates, and writes it into the built site. It is visible to anyone who opens the site, so never put a secret in a `NEXT_PUBLIC_` variable.

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | API information and storage type |
| `GET` | `/health` | Health check |
| `POST` | `/chat` | Send a message and get a reply |
| `GET` | `/conversation/{session_id}` | Get a saved conversation (local only, API Gateway doesn't expose it) |

`POST /chat` takes a `message` and an optional `session_id`. Send back the `session_id` from the first reply to continue the same conversation:

```bash
curl -X POST http://localhost:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "What do you do?"}'
```

The API has no authentication, so anyone with its URL can send messages that you pay for.

## Deploy to AWS

You need [Terraform](https://developer.hashicorp.com/terraform/install) 1.10 or later and the AWS CLI, signed in as a user who can create the resources. To deploy from your own computer, you also need Docker, uv and Node.js.

### One-time setup

**1. Create the bucket for Terraform state:**

```bash
cd terraform-state
terraform init
terraform apply
cd ..
```

**2. Create the role for GitHub Actions.** If you're using your own copy of this repo, first set `github_repository` in `terraform-github/main.tf` to your owner and repo names and IDs. Then:

```bash
cd terraform-github
terraform init
terraform apply
cd ..
```

**3. Add these repository secrets** on GitHub, under Settings > Secrets and variables > Actions:

| Secret | Value |
| --- | --- |
| `AWS_ROLE_ARN` | The `github_actions_role_arn` output from step 2 |
| `DEFAULT_AWS_REGION` | `us-east-1` |
| `AWS_ACCOUNT_ID` | Your 12-digit AWS account ID |

### Deploy

| Environment | How to deploy |
| --- | --- |
| `dev` | Push to `main` |
| `test`, `prod` | On GitHub, go to Actions > Deploy Digital Twin > Run workflow |

`prod` also needs a `terraform/prod.tfvars` file with its settings, such as a custom domain. The available settings are in `terraform/variables.tf`.

To deploy from your own computer instead, start Docker and run:

```bash
./scripts/deploy.sh dev
```

Either way, `deploy.sh` builds the Lambda package, applies Terraform without asking for confirmation, then builds the frontend and uploads it. It prints the CloudFront URL at the end. The workflow also clears the CloudFront cache. After a local deploy, visitors may see the old version for up to an hour.

### Destroy an environment

On GitHub, go to Actions > Destroy Environment > Run workflow, or run:

```bash
./scripts/destroy.sh dev
```

Both ask you to type the environment name first. This permanently deletes the environment's saved conversations.
