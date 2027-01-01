# Career Growth

A personal job search dashboard for a 60-day plan to grow monthly income from $1,200 to $3,000. The app uses plain HTML, CSS and JavaScript, a Node.js server and the MongoDB driver. There is no build step.

## Start locally

Use Node.js 22.9 through 24. From the project folder, run these commands once.

```sh
npm ci
cp -n .env.example .env
```

Open `.env` and set `APP_PASSWORD` to a unique password. This is the only login field. Always keep the database password separate. Leave the existing file in place if already configured.

- **With Atlas** set `MONGODB_URI` to the Node.js driver connection string and allow your public IP in Atlas. Run `npm start`.
- **Without Atlas** run `npm run local`. Records are saved in `data/workspace.json` on your computer.

Open [localhost:3000](http://localhost:3000). Use Export backup and Restore backup to move records between the two storage modes. Restoring replaces the entire workspace after confirmation. Keep exported files private.

## Career plan

The dashboard follows the selected date, starting with Day 1 on the start date in Settings.

| Days | Focus |
| --- | --- |
| 1–7 | Prepare your goals and skills review, CV, LinkedIn, other profiles, portfolio, three case studies and interview plan. Each day has a separate priority. |
| 8–30 | Apply for jobs and contact companies. Daily counts appear alongside targets. |
| 31–60 | Prepare for interviews, follow up, continue applying and negotiate offers. |

Check a priority to count it toward preparation progress. You can still log events, create jobs or view weekly and overall statistics on any day.

In Settings, change a phase name, add or remove preparation days, adjust the final outreach day or change the total duration. The remaining two phases each have their own recurring checklist and targets. Past days with records and checklists with checked items retain their saved tasks. Existing job histories and updates stay in place.

Use the arrow keys to navigate dropdowns, Enter to select and Escape to cancel. Company suggestions also accept free text.

## Daily workflow

1. In **Settings**, set your monthly income, goal, start date, duration and checklist. The initial daily targets are 13 applications, 5 outreach contacts and 2 follow-ups. Set a target to zero to hide it. Targets are separate from manual checkboxes.
2. On **Dashboard**, pick a date or use Today. Dates use Addis Ababa time. Check tasks as you complete them and add daily notes. Editing the checklist preserves the previous list on past days with saved checks or notes.
3. Use **New job** for an opportunity. Record its company, role, platform, expected monthly pay, contact and link. Open the job to record each new status and its activity date. The most recent dated status determines the current stage. Use the follow-up checkbox to log a completed follow-up and set the next date if needed.
4. Use **Add update** for standalone activity such as a recruiter call or interview practice. Search and edit updates in **Timeline**. Log each event once. A quick update does not change a job's status.
5. Review **Jobs** for upcoming interviews and follow-ups. Scheduling a date does not increment completed activity. Closed jobs leave the schedule. There are no automatic reminders.

Switch the dashboard totals between one day, seven days ending on the selected date and all time. Each tracked job counts once per stage within the period. Follow-ups and standalone updates count individually. Overall reply rate uses jobs with explicit Applied and Responded history. The income bar uses the current income you enter in Settings.

## Deploy on Render Free with MongoDB Atlas

1. Create an [Atlas M0 cluster](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) or use your existing one. Give a database user read/write access to just `career_growth`. Copy the Node.js connection string, replacing placeholders and URL-encoding reserved characters in credentials.
2. Push the project, including `render.yaml` and `package-lock.json`, to a private Git repository. Exclude `.env`, local data, backups and `node_modules`.
3. In Render select **New → Blueprint** and connect the repository. The [Blueprint](https://render.com/docs/infrastructure-as-code) selects a Free Node web service with `npm ci`, `npm start` and health path `/health`. Enter `MONGODB_URI` and a strong, unique `APP_PASSWORD` of at least 16 characters when prompted. The database defaults to `career_growth`. Render provides the port and hostname.
4. In the service's **Connect → Outbound** panel copy the [outbound IP ranges](https://render.com/docs/outbound-ip-addresses). Add them to the [Atlas project IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). If the first deployment failed before network access was ready, redeploy the latest commit.
5. Open the service's HTTPS **onrender.com** address, sign in, save an update and reload. The footer should show MongoDB. Use the same cluster and database as your local Atlas setup to share records.

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes. Waking it may take about a minute. Records persist in Atlas. Login sessions are in memory and end after 12 hours or a server restart. If your session ends while editing, sign in in another tab and retry saving. Change the password through the environment and restart the server.

## Tests

Run `npm test` to check authentication, stale writes, local persistence, validation, backup compatibility, scheduled events, statistics and checklist history. Tests use temporary local storage and do not require Atlas credentials.
