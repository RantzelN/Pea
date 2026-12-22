# Performance Evaluation App (PEA) 3.0

Seven Seven Global Services Inc. A simpler performance evaluation app with 360-degree feedback.
It follows the **PEA TO BE** process (13 steps, five pages).

## What is real and what is simulated

| Part | Status |
|---|---|
| All pages, the full evaluation process, 360 calculation, permissions, PDF and Excel export | Working |
| Data storage | **In memory.** Sample data; everything resets when the server restarts |
| Sign-in | **Demo only.** Pick a sample account. Connect the company gateway before real use |
| Salesforce sync, Salary Adjustment, email | **Simulated.** Recorded in the app, nothing is sent |

Do not enter real employee evaluations until a database and real sign-in are in place.

## Run it

```bash
npm install
npm run dev        # http://localhost:5180 (API on :4000)
npm test           # 29 API tests: permissions, anonymity, calculation, every process step
npm run test:ui    # 18 browser tests (uses installed Chrome)
npm run build && npm start
```

The sign-in page shows six sample users, one for each role:

| Role | Sample user | What they do |
|---|---|---|
| HR Admin | Elena Park (Level 3) | Creates cycles and forms, tracks progress, exports, closes the cycle |
| Manager | Marco Lim | Confirms raters, evaluates, reviews and shares results |
| Employee | Ana Reyes | Completes a self-evaluation, sees and acknowledges results |
| Tower Head | Tomas Villar | Approves final ratings (the "Approver" in the Excel). Also has My Team, because managers report to them |
| Peer | Ben Santos | Gives a colleague anonymous feedback |
| System Admin | Ines Salazar | Checks Salesforce data and change logs |

"Peer" is a relationship, not a permission: any employee can be chosen as a colleague's peer.
Everyone else is under **Other sample employees**, so you can finish the steps of other raters and managers.

## The process

`Preparing → Evaluating → Manager Review → For Approval → Approved → Shared → Acknowledged`

1. HR creates a cycle on one page. The app suggests raters.
2. Managers confirm or reject each team member, and can assign peers. Before the evaluations are sent they can add or remove peers; afterwards they can only add. Only confirmed people are evaluated. Rejected people go to HR Admin, who changes their manager, removes them or asks again. HR can also confirm for a manager who does not respond.
3. On the start date everyone gets the same short form in **My Tasks**. Reminders go out 7, 3 and 1 days before the due date.
4. The app calculates the 360 result. The manager adds a summary and submits it.
5. The approver approves, changes the rating, or returns it. The original rating is always kept.
6. The manager discusses the result, records goals and shares it. The employee acknowledges it.
7. HR closes the cycle when every result is acknowledged. It becomes read-only.

## 360 rules

* Raters are the employee, their manager and peers. **Employees never evaluate their manager.**
* Weights: Self 12.5%, Manager 62.5%, Peers 25%. HR can change them for each cycle.
* Peers need at least 3 responses. Otherwise the group is hidden and its weight is shared among the others in proportion.
* Results never include peer names. Only HR Level 3 can open individual forms, and each view is logged.
* HR Admin can download each employee's self-evaluation and manager evaluation as PDF (within their HR level; logged). Peer forms cannot be downloaded.
* A group's rating is the average of all its answers. Ratings have 2 decimals.

## Questionnaires

* HR builds forms in **Admin > Forms**. When creating a cycle, HR picks one form for everyone and can add a different one for a tower, a project team or a manager's direct reports.
* If someone matches more than one row, the order is: manager, project team, tower, then the default.
* Everyone who rates the same employee gets the same form. HR can change it for one employee until the evaluations are sent.
* Ratings from different forms are harder to compare. Keep some sections the same in every form.

## Security model

There is one menu and no role switching. The server works out each user's pages from their assigned roles, and every request
checks both the role **and** the record: managers only their direct reports, approvers only their assigned employees,
raters only their own forms, HR by level. Hiding a button is never the only control.

## Decisions to confirm with HR

1. 360 feedback affects the final rating, and so pay. Set Peers to 0% to use it for development only.
2. The Tower Head who approves is the nearest one above the manager. If there is none, it is the person at the top of the reporting line.
3. Anyone with direct reports is a Manager in the app.
4. Employees see their final rating, the manager's summary and unnamed peer comments.
5. The result is calculated as soon as every rater has submitted, without waiting for the due date.
6. A cycle can close only when every result is acknowledged, so one employee who does not respond keeps it open.
7. An employee can be in only one open cycle at a time.
8. A returned self-evaluation that is not corrected in 5 working days falls back to the first submission. Holidays are not considered.
9. HR users cannot open their own record in Admin, and see results only when employee and manager are at or below their HR level.
10. Different teams can have different questions, and their ratings count the same way.
11. Employees added or confirmed after the evaluation period ends get only a manager evaluation.

## Where things are

```
server/data.js        sample employees, forms, change log, simulated email and Salesforce
server/process.js     the whole process and the 360 calculation
server/app.js         routes and permission checks
src/pages/            Tasks, Results, Team, Approvals, Admin*
src/components/       layout, shared controls, evaluation form, result view
src/styles.css        colors, type and component styles
```

## Placeholders

* **Logo**: the "77" mark in `src/components/Layout.tsx` stands in for the official one.
* **Links**: set `VITE_COMPANY_URL` and `VITE_GATEWAY_URL`.
