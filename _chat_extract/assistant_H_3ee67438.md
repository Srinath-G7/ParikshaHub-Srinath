# ParikshaHub — Complete beginner-friendly implementation guide

I'll walk you through everything, from creating an empty project on your MacBook to submitting the assessment, including terminal commands, Cursor prompts, infrastructure setup, testing, GitHub, deployment and recording the walkthrough.

Since you already have experience with React and TypeScript, I'll explain the distributed backend, Docker, RabbitMQ and worker architecture from a beginner's perspective.

**We will use Cursor Agent to implement the code, but you will control the architecture, validate each phase and understand how everything works.**

Do not ask Cursor to build the entire application in one go. Implement it in smaller phases so that errors do not accumulate.

## Phase 1 — Development environment

 Step 1 of 15 

### 1.1 Install the required software

Open your MacBook terminal and check whether you have the following installed.

```bash
node -v
npm -v
git --version
docker --version
docker compose version
brew --version
```

You need:

| Software | Purpose |
|---|---|
| Node.js 22 LTS | Running backend and frontend |
| npm | Managing dependencies |
| Git | Version control |
| Docker Desktop | Running services and databases |
| Docker Compose | Managing all containers together |
| Cursor | AI-assisted implementation |
| GitHub account | Hosting source code |

If you are missing Node.js or Git:

```bash
brew install node@22
brew install git
```

Install Docker Desktop if required:

```bash
brew install --cask docker
```

Install Cursor if required:

```bash
brew install --cask cursor
```

Open Docker Desktop:

```bash
open -a Docker
```

Once Docker Desktop is running, verify it:

```bash
docker run --rm hello-world
```

You should see `Hello from Docker!`.

You do not need to manually install PostgreSQL, Redis, RabbitMQ or MinIO on your Mac. Docker will handle all of them.

## Phase 2 — Create the project

 Step 2 of 15 

### 2.1 Download the assessment documentation pack

Download the `ParikshaHub_Assessment_Pack.zip` attachment from my previous response.

Assuming it is saved in your Downloads folder, run:

```bash
mkdir -p ~/Developer/parikshahub
cd ~/Developer/parikshahub

unzip ~/Downloads/ParikshaHub_Assessment_Pack.zip
```

Check the extracted structure:

```bash
ls -la
find . -maxdepth 3 -type f
```

Your project should have the following documents at its root. If the archive extracted into a nested directory, open that directory instead.

 
 **parikshahub/** 
 README.md 
 IMPLEMENTATION_PROMPT.md 
 SUBMISSION.md 
 docs/ 
 {#each ["solution.md","openapi.yaml","events.md","operations.md","testing.md"] as f}
 {f} 
 {/each}
 

### 2.2 Initialize Git

From the directory containing `README.md`:

```bash
git init
git branch -M main
```

Create your `.gitignore` file:

```bash
cat > .gitignore <<'EOF'
node_modules/
dist/
coverage/
.env
.env.*
!.env.example
.DS_Store
*.log
artifacts/
EOF
```

Commit your initial documentation:

```bash
git add .
git commit -m "docs: define assessment requirements and architecture"
```

### 2.3 Open the project in Cursor

```bash
cursor .
```

If the command is unavailable, open Cursor manually and select **File → Open Folder → parikshahub**.

Open the Agent panel using `Cmd + I` and select Agent mode.

You will use the prompts in the following phases sequentially.

