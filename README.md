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

- Reads public job feeds of about 140 employers (Greenhouse, Lever, Ashby and others). A source that fails is shown as failed, never as "no jobs".
- Checks each job against your answers and quotes the sentence it used. If the posting does not say, the app says so.
- Prepares an answer sheet, the proof to lead with and a message draft for jobs you choose to pursue.
- Fills plain fields on Greenhouse, Lever and Ashby forms in a separate Chrome window.

## What it never does

It does not press Submit, solve CAPTCHAs, ask for your job site passwords, send messages, or invent a chance of getting hired.

It works without any AI model. Your resume, answers, contacts and email stay in the `data` folder, which git ignores.

Missed checks are caught up when you next open the app. To have it start with Windows, put a shortcut to `start.cmd` in the folder that opens when you run `shell:startup`.
