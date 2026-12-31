# Job

A personal job and internship finder. It checks employers' own job boards, works out what you can apply for, prepares each application, and leaves every decision, message and submission to you.

Built on [JobOps](https://github.com/DaKheera47/job-ops) v0.15.0 by the JobOps contributors. Same licence: AGPL-3.0 with the Commons Clause, so it may not be sold. See [LICENSE](LICENSE).

## Start it

Windows: double-click `start.cmd`. Anywhere else: `node scripts/start.mjs`. You need Node 22.

The first start installs packages and builds the screens. Later starts take a few seconds, then your browser opens at http://localhost:3001. Create an account; it exists only on your computer.

Then, once:

1. **Proof**: paste or upload your resume and confirm the lines that are true. Only confirmed lines are used.
2. **Questions**: answer the seven about you, such as graduation month, branch and cities. Nothing is guessed.
3. **People** (optional): import your LinkedIn connections file to see who works where.

After that, open **Today**. It holds at most ten jobs, and the same job is not shown twice as new.

## What it does

- Reads public job feeds of about 140 employers (Greenhouse, Lever, Ashby and others). It also searches [Freehire](https://freehire.me), an open index of millions of jobs that is free for personal use, and keeps only recent internships and junior tech jobs. A source that fails is shown as failed, never as "no jobs".
- Checks each job against your answers and quotes the sentence it used. If the posting does not say, the app says so.
- Prepares an answer sheet, the proof to lead with and a message draft for jobs you choose to pursue.
- Writes a cover letter from your resume only. A sentence your resume does not back up is taken out and listed under the letter with the reason. You can edit the result.
- Warns when a job may be a ghost job: posted more than 90 days ago, or closed and posted again. The job stays in the list.
- Filters by stated pay, a monthly stipend or yearly pay in rupees, and counts the jobs that state none.
- Never shows a company again once you say so. You can undo this under **Sources and rules**.
- Fills plain fields on Greenhouse, Lever and Ashby forms in a separate Chrome window.
- For any company you type, or a job you choose to pursue, searches the web for up to ten people you do not know who may refer you. Each one comes with links to the public pages that tie them to the employer, and a message for you to edit and send.

## Finding people to ask

Open **Referrals** and type a company, or choose **Find people to ask** on a job you are pursuing. A search takes a minute or two. The app reads:

- **The web**, through [SearXNG](https://github.com/searxng/searxng), a search engine program that runs on your computer and needs no account. The first start downloads it in the background into `tools`. Only the company and the role are sent to the public search engines. They sometimes refuse; the app then says so. Set `WEB_SEARCH=off` to go without it.
- **GitHub's public API**, without an account: the employer's own organisation, its recent commits and its public members. A commit alone is not enough, because anyone can send code to a public project. The person's profile or public membership must name the employer.
- **The employer's team page and blog**, through WebCrawler. The search and the page reading both need WebCrawler, set up below. The local model copies names from the page, and the app drops any name that is not really there.

It never opens LinkedIn. It uses only the title and lines that a search engine shows for a public profile or post. Links open in your own browser, including one for your college's alumni at that employer. Email addresses and phone numbers are not collected.

GitHub allows 60 free reads an hour and one search uses about 20, so three searches an hour is the limit. Somebody may have changed jobs since, so check before you write.

## Optional: the local model and the web

The app works without these. With them, it also reads unclear postings, searches employers that have no job feed, matches oddly worded form questions and checks a filled form.

1. Install [Ollama](https://ollama.com), then run `ollama pull qwen3.5:4b`. It needs about 6 GB of graphics memory.
2. Get [WebCrawler](https://github.com/Pradyuman-aviator/WebCrawler) and run `npm install && npm run build` in it. Put it beside this folder as `WebCrawler`, or set `WEB_CRAWLER_DIR` to its place.

Each of the four parts has its own switch in the app. `AGENT_MODEL` names a different Ollama model, and `AGENT_READING_MODEL` one for reading postings only. If a model named `jobpilot-4b` is installed, it reads the postings and Qwen does the rest.

## What it never does

It does not press Submit, solve CAPTCHAs, ask for your job site passwords, send messages, or invent a chance of getting hired.

It works without any AI model. Your resume, answers, contacts and email stay in the `data` folder, which git ignores.

Missed checks are caught up when you next open the app. To have it start with Windows, put a shortcut to `start.cmd` in the folder that opens when you run `shell:startup`.
