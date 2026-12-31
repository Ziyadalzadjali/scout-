# Import the n8n workflows

There are 14 files in `n8n/workflows`. n8n only decides when things start, waits and retries. All research, limits and budgets are in the app, so changing a workflow cannot raise a budget.

Tested with n8n 2.49.9: all files were imported, WF01 started the whole daily chain in the right order against demo data, WF09, WF12, WF13 and WF14 were started through their webhooks, and a deliberate failure reached the app's activity list.

## Before you start

- The app is running and `INTERNAL_API_TOKEN` is set.
- n8n can reach the app. On the server this needs one Docker network connection, see step 6 in [DEPLOYMENT.md](../../docs/DEPLOYMENT.md).
- Your other workflows are not changed: these have their own names and IDs, starting with "Scout".

## Steps

1. In n8n choose **Credentials > Create > Header Auth**. Call it `Scout service token`. Name: `Authorization`. Value: `Bearer ` followed by your `INTERNAL_API_TOKEN`.
2. Import each file with **Create workflow > Import from file**, WF12 first. Or import all at once: copy the folder into the n8n container, then run

   ```bash
   n8n import:workflow --separate --input=/path/to/workflows
   ```

3. In each workflow, open the nodes with a warning and choose the credential `Scout service token`. The Webhook node needs it too.
4. Open **Config** in each workflow and check both addresses.

   | Name | Meaning | Usual value |
   | --- | --- | --- |
   | `appUrl` | Where n8n reaches the app | `http://scout-app:3000` on a shared Docker network |
   | `n8nUrl` | Where n8n reaches itself | `http://127.0.0.1:5678` |

   WF12 has a second one, **Config for errors**.
5. In each workflow's **Settings**, check that **Error workflow** is "Scout WF12 Error recovery". If you imported by hand, choose it.
6. Publish WF02 to WF14 first, and WF01 last. WF01 then starts the day.

There are no environment variables to set in n8n.

## How they work together

WF01 runs every 10 minutes and asks the app what is due. The app answers with the stages whose time has come (Asia/Muscat) and whose earlier stages have ended. WF01 then calls each one.

| Time | Workflow | Starts after |
| --- | --- | --- |
| 05:00 | WF03 Source discovery | |
| 06:00 | WF04 Source validation | WF03 |
| 07:00 | WF02 Property search | WF04 |
| 08:00 | WF05 Location analysis, then WF06 Competitors | WF02 |
| 09:00 | WF07 Scoring, then WF08 Off-market leads | WF05 and WF06 |
| 10:00 | WF10 Daily report, and WF14 Weekly report on Sundays | WF07 |
| 12:00 | WF11 Price and availability | WF02 |
| 23:00 | WF09 Self-improvement, then WF13 Feedback | WF10 |
| Every 15 minutes | WF12 Error recovery | |

Change the times in **Settings** in the dashboard, not in n8n.

## Errors, retries and limits

- **Requests** try up to 3 times, or 5 while waiting, and stop after 30 to 40 seconds.
- **Steps** are retried only for temporary faults, 30 seconds apart, as decided by the app.
- **Two runs of the same workflow** cannot overlap. The database refuses the second, and n8n then ends quietly.
- **Time limit**: each workflow has its own, set in its Settings.
- **A crash**: WF12 closes a run that has been silent for 10 minutes, tries it again up to twice that day and shows an alert in the dashboard.

Each webhook workflow has pinned test data marked "TEST DATA". n8n uses it only when you test in the editor.

If n8n runs in queue mode with separate workers, `127.0.0.1` is wrong for `n8nUrl`. Use the address of the main or webhook process.
