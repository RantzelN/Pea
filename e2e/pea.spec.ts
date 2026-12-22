import { test, expect, type Page } from '@playwright/test';

// Tests run in order against one fresh server (in-memory sample data).
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, name: string) {
  await page.goto('/login');
  const user = page.getByRole('button', { name: `Sign in as ${name}` });
  await expect(page.locator('.user-pick')).toHaveCount(6);
  if (!(await user.isVisible())) await page.getByText('Other sample employees').click();
  await user.click();
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
}
async function signOut(page: Page) { await page.locator('.profile-btn').click(); await page.getByRole('menuitem', { name: 'Log out' }).click(); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(); }
const menu = (page: Page, item: string) => page.locator('.nav a', { hasText: item }).click();
const toast = (page: Page, text: string | RegExp) => expect(page.locator('.toast', { hasText: text }).first()).toBeVisible();
const row = (page: Page, text: string) => page.locator('tbody tr', { hasText: text });
const dialog = (page: Page) => page.getByRole('dialog');
async function rateAll(page: Page, n: number) { await expect(page.locator('.rate').first()).toBeVisible(); for (const l of await page.locator('.rate .scale label', { hasText: new RegExp(`^${n}$`) }).all()) await l.click(); }

test('the six users each see only the pages of their role', async ({ page }) => {
  const mine = ['My Tasks', 'My Results'];
  await page.goto('/login');
  await expect(page.locator('.user-pick b')).toHaveText(['HR Admin', 'Manager', 'Employee', 'Tower Head', 'Peer', 'System Admin']);
  for (const [name, role, items] of [['Elena Park', 'HR Admin', [...mine, 'Admin']], ['Marco Lim', 'Manager', [...mine, 'My Team']], ['Ana Reyes', 'Employee', mine], ['Tomas Villar', 'Tower Head', [...mine, 'My Team', 'Approvals']], ['Ben Santos', 'Employee', mine], ['Ines Salazar', 'System Admin', [...mine, 'Admin']]] as const) {
    await signIn(page, name);
    await expect(page.locator('.nav a')).toHaveText([...items]);
    await expect(page.locator('.profile-name small')).toHaveText(role);
    await signOut(page);
  }
});

test('typing a URL does not open pages outside your roles', async ({ page }) => {
  await signIn(page, 'Ana Reyes');
  for (const url of ['/team', '/approvals', '/admin', '/admin/cycles', '/admin/forms', '/admin/system']) { await page.goto(url); await expect(page.getByText('You do not have access to this page')).toBeVisible(); }
  const status = await page.evaluate(async () => (await fetch('/api/admin/change-logs', { headers: { Authorization: `Bearer ${sessionStorage.getItem('pea.token')}` } })).status);
  expect(status).toBe(403);
});

test('evaluation: autosave, required ratings, review, submit, read-only copy', async ({ page }) => {
  await signIn(page, 'Ana Reyes');
  await page.getByRole('link', { name: 'Start evaluation of yourself' }).click();
  await page.getByRole('button', { name: 'Review answers' }).click();
  await expect(page.getByText('Choose a rating.')).toHaveCount(12);
  await page.locator('.rate .scale label', { hasText: /^5$/ }).first().click();
  await page.getByLabel('What do you do well?').fill('Testing & automation');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('What do you do well?')).toHaveValue('Testing & automation');
  await expect(page.getByText('1 of 12 rated')).toBeVisible();
  // Leaving right after a change still saves it.
  await page.locator('.rate').nth(1).locator('.scale label', { hasText: /^3$/ }).click();
  await menu(page, 'My Tasks');
  await page.reload();
  await page.getByRole('link', { name: 'Continue evaluation of yourself' }).click();
  await expect(page.getByText('2 of 12 rated')).toBeVisible();
  await rateAll(page, 4);
  await page.getByRole('button', { name: 'Review answers' }).click();
  await expect(page.getByText('Check your answers')).toBeVisible();
  await page.getByRole('button', { name: 'Submit' }).click();
  await toast(page, 'Evaluation submitted');
  await page.getByText(/Submitted evaluations/).click();
  await page.locator('.task', { hasText: 'Yourself' }).filter({ hasText: /Submitted/ }).first().getByRole('link', { name: 'View' }).click();
  await expect(page.locator('.rate input:enabled')).toHaveCount(0);
});

test('manager confirms suggested raters and can change peers', async ({ page }) => {
  await signIn(page, 'Marco Lim');
  await page.getByRole('link', { name: /Open: Confirm or reject 1 team member/ }).click();
  await page.getByRole('button', { name: 'Assign peers for Luis Tan' }).click();
  const picked = dialog(page).getByRole('checkbox', { checked: true });
  await expect(picked.first()).toBeVisible();
  while ((await picked.count()) > 2) await picked.last().uncheck();
  await expect(dialog(page).getByText(/peer feedback will not count/)).toBeVisible();
  await dialog(page).getByLabel(/Leo Garcia/).check();
  await dialog(page).getByRole('button', { name: 'Save peers' }).click();
  await expect(page.locator('.task .tag', { hasText: 'Leo Garcia' })).toBeVisible();
  // Reject, undo, then confirm. Only then can Marco evaluate Luis.
  await page.getByRole('button', { name: 'Reject Luis Tan' }).click();
  await dialog(page).getByRole('button', { name: 'Reject' }).click();
  await expect(dialog(page).getByText('Remarks are required to continue.')).toBeVisible();
  await dialog(page).getByLabel(/Reason/).fill('Not on my team');
  await dialog(page).getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByRole('region', { name: 'Rejected' })).toContainText('Not on my team');
  await page.getByRole('button', { name: 'Undo rejection of Luis Tan' }).click();
  await menu(page, 'My Tasks'); await expect(page.getByRole('link', { name: 'Start evaluation of Luis Tan' })).toHaveCount(0);
  await menu(page, 'My Team');
  await page.getByRole('button', { name: 'Confirm Luis Tan' }).click();
  await toast(page, '1 team member confirmed. You can now evaluate them in My Tasks.');
  await expect(row(page, 'Luis Tan')).toContainText('Evaluating');
  await menu(page, 'My Tasks'); await expect(page.getByRole('link', { name: 'Start evaluation of Luis Tan' })).toBeVisible();
});

test('manager reviews and submits; feedback stays anonymous', async ({ page }) => {
  await signIn(page, 'Marco Lim');
  await menu(page, 'My Team');
  await page.getByRole('link', { name: 'Review Ben Santos' }).click();
  await expect(row(page, 'Peers').first()).toContainText('4');
  await expect(page.locator('main')).not.toContainText('Ana Reyes');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('Add a short summary.')).toBeVisible();
  await page.getByLabel(/Your summary/).fill('Strong QA lead this year.');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await toast(page, 'Submitted for approval.');
  await expect(page.locator('.result-hero')).toContainText('For Approval');
});

test('approver changes a rating, restores it, and approves several at once', async ({ page }) => {
  await signIn(page, 'Tomas Villar');
  await menu(page, 'Approvals');
  await page.getByRole('link', { name: 'Open Ben Santos' }).click();
  await page.getByRole('button', { name: 'Change rating' }).click();
  await dialog(page).getByLabel(/New rating/).fill('4.5');
  await dialog(page).getByRole('button', { name: 'Change rating' }).click();
  await expect(dialog(page).getByText('Remarks are required to continue.')).toBeVisible();
  await dialog(page).getByLabel(/Remarks/).fill('Calibration');
  await dialog(page).getByRole('button', { name: 'Change rating' }).click();
  await expect(page.locator('.hero-rating')).toContainText('4.50');
  await page.getByRole('button', { name: 'Restore original' }).click();
  await dialog(page).getByLabel(/Remarks/).fill('Undo');
  await dialog(page).getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('.hero-rating')).not.toContainText('Original');
  await menu(page, 'Approvals');
  await page.getByLabel('Select Ben Santos').check(); await page.getByLabel('Select Jon Aquino').check();
  await page.getByRole('button', { name: 'Approve (2)' }).click();
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await toast(page, '2 ratings approved.');
  await expect(row(page, 'Ben Santos')).toHaveCount(0);
});

test('manager shares the result and the employee acknowledges it', async ({ page }) => {
  await signIn(page, 'Marco Lim');
  await menu(page, 'My Team');
  await page.getByRole('link', { name: 'Discuss and share Ben Santos' }).click();
  await page.getByLabel(/Goals for the next cycle/).fill('Lead the test plan\nMentor one teammate');
  await page.getByRole('button', { name: 'Share with Ben' }).click();
  await toast(page, 'Result shared with Ben.');
  await page.locator('.profile-btn').click(); await page.getByRole('menuitem', { name: 'Log out' }).click();
  await signIn(page, 'Ben Santos');
  await page.getByRole('link', { name: /View and acknowledge/ }).click();
  await expect(page.locator('main')).toContainText('Lead the test plan');
  await expect(page.locator('main')).not.toContainText('Calibration');
  await page.getByRole('button', { name: 'Acknowledge' }).click();
  await dialog(page).getByLabel('Comment (optional)').fill('Thank you');
  await dialog(page).getByRole('button', { name: 'Acknowledge' }).click();
  await expect(page.getByText(/You acknowledged this result/)).toBeVisible();
});

test('the named users take one evaluation from form to acknowledgement', async ({ page }) => {
  test.slow();
  const evaluate = async (who: string, link: string) => {
    await signIn(page, who); await page.getByRole('link', { name: link }).click(); await rateAll(page, 4);
    await page.getByRole('button', { name: 'Review answers' }).click(); await page.getByRole('button', { name: 'Submit' }).click(); await toast(page, 'Evaluation submitted'); await signOut(page);
  };
  // Ana's self-evaluation was submitted in an earlier test.
  await evaluate('Ben Santos', 'Start evaluation of Ana Reyes');
  await evaluate('Marco Lim', 'Start evaluation of Ana Reyes');
  await signIn(page, 'Marco Lim'); await menu(page, 'My Team'); await page.getByRole('link', { name: 'Review Ana Reyes' }).click();
  await page.getByLabel(/Your summary/).fill('Great year.'); await page.getByRole('button', { name: 'Submit for approval' }).click(); await toast(page, 'Submitted for approval.'); await signOut(page);
  await signIn(page, 'Tomas Villar'); await menu(page, 'Approvals'); await page.getByRole('link', { name: 'Open Ana Reyes' }).click();
  await page.getByRole('button', { name: /^Approve/ }).click(); await dialog(page).getByRole('button', { name: 'Approve' }).click(); await toast(page, 'Rating approved.'); await signOut(page);
  await signIn(page, 'Marco Lim'); await menu(page, 'My Team'); await page.getByRole('link', { name: 'Discuss and share Ana Reyes' }).click();
  await page.getByLabel(/Goals for the next cycle/).fill('Lead a project'); await page.getByRole('button', { name: 'Share with Ana' }).click(); await toast(page, 'Result shared with Ana.'); await signOut(page);
  await signIn(page, 'Ana Reyes'); await page.getByRole('link', { name: /View and acknowledge/ }).click();
  await page.getByRole('button', { name: 'Acknowledge' }).click(); await dialog(page).getByRole('button', { name: 'Acknowledge' }).click();
  await expect(page.getByText(/You acknowledged this result/)).toBeVisible();
});

test('HR creates a cycle on one page', async ({ page }) => {
  await signIn(page, 'Elena Park');
  await menu(page, 'Admin');
  await page.getByRole('link', { name: 'New cycle' }).click();
  await page.getByText('Rating weights').click();
  await page.getByLabel('Peers (%)').fill('35');
  await expect(page.getByText('Total: 110%. It must be 100%.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create cycle' })).toBeDisabled();
  await page.getByLabel('Peers (%)').fill('25');
  await page.getByLabel('Digital Engineering (8)').check();
  for (const x of ['Customer Operations (4)', 'Shared Services (3)', 'Field Services (5)']) await page.getByLabel(x).uncheck();
  await expect(page.getByText('0 employees will be included. 8 skipped')).toBeVisible();
  await page.getByRole('button', { name: 'Create cycle' }).click();
  await expect(page.getByRole('alert')).toContainText('already in an open cycle');
});

test('HR gives a team its own questionnaire', async ({ page }) => {
  await signIn(page, 'Elena Park');
  await page.goto('/admin/cycles/new');
  const q = page.getByRole('region', { name: 'Questionnaires' });
  await q.getByRole('button', { name: 'Add a team questionnaire' }).click();
  await page.getByRole('button', { name: 'Create cycle' }).click();
  await expect(page.getByRole('alert')).toContainText('Finish or remove');
  await q.getByLabel(/^Team/).selectOption({ label: 'Site Installation team' });
  await q.getByLabel(/^Form/).selectOption({ label: 'Field Services Evaluation · 12 questions' });
  await expect(q.getByText('3 employees: Nina Torres, Omar Diaz, Paula Chen')).toBeVisible();
  await expect(q.getByText('2 employees: Quinn Ramos, Rita Gomez')).toBeVisible();
  await page.getByRole('button', { name: 'Create cycle' }).click();
  await toast(page, 'Cycle created for 5 employees');
  await expect(row(page, 'Omar Diaz')).toContainText('Field Services Evaluation');
  await expect(row(page, 'Quinn Ramos')).toContainText('360 Evaluation');
  await row(page, 'Quinn Ramos').getByRole('link').click();
  await page.getByRole('button', { name: 'Change questionnaire' }).click();
  await dialog(page).getByLabel(/New questionnaire/).selectOption({ index: 1 });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.result-hero')).toContainText('Field Services Evaluation');
});

test('My Team and Approvals open on the cycle that has your people', async ({ page }) => {
  // The newest cycle has only Field Services in it.
  await signIn(page, 'Marco Lim'); await menu(page, 'My Team');
  await expect(page.getByLabel('Evaluation cycle')).toHaveValue('C-2'); await expect(row(page, 'Luis Tan')).toBeVisible(); await signOut(page);
  await signIn(page, 'Tomas Villar'); await menu(page, 'Approvals');
  await expect(page.getByLabel('Evaluation cycle')).toHaveValue('C-2'); await signOut(page);
  await signIn(page, 'Nina Torres'); await page.getByRole('link', { name: /Open: Confirm or reject 4 team members/ }).click();
  await expect(page.getByLabel('Evaluation cycle')).not.toHaveValue('C-2');
  await page.getByRole('button', { name: 'Reject Rita Gomez' }).click(); await dialog(page).getByLabel(/Reason/).fill('Reports to Sam');
  await dialog(page).getByRole('button', { name: 'Reject' }).click(); await toast(page, 'Rita Gomez rejected.');
  await page.getByRole('button', { name: 'Confirm all (3)' }).click(); await toast(page, '3 team members confirmed.');
  await expect(row(page, 'Omar Diaz')).toBeVisible(); // stays on the same cycle
  await expect(page.getByRole('region', { name: 'Direct reports' })).not.toContainText('Rita Gomez'); await signOut(page);
  // HR Admin gives Rita the right manager.
  await signIn(page, 'Elena Park'); await page.getByRole('link', { name: /Open: Fix 1 employee rejected/ }).click();
  await page.getByRole('link', { name: 'Fix Rita Gomez' }).click(); await page.getByRole('button', { name: 'Change manager' }).click();
  await dialog(page).getByLabel(/New manager/).selectOption({ label: 'Sam Ortega · Group Director' }); await dialog(page).getByRole('button', { name: 'Save' }).click();
  await toast(page, 'Manager changed.'); await expect(page.locator('.result-hero')).toContainText('Manager: Sam Ortega');
});

test('a manager assigns a peer to someone already being evaluated', async ({ page }) => {
  await signIn(page, 'Tomas Villar'); await menu(page, 'My Team');
  await page.getByRole('button', { name: 'Assign peers for Marco Lim' }).click();
  await expect(dialog(page).getByRole('checkbox', { name: /Carla Mendoza/ })).toBeDisabled();
  await dialog(page).getByRole('checkbox', { name: /Dana Cruz/ }).check();
  await dialog(page).getByRole('button', { name: 'Save peers' }).click(); await toast(page, 'Peers updated.');
});

test('HR downloads an employee evaluation as PDF', async ({ page }) => {
  await signIn(page, 'Elena Park'); await page.goto('/admin/cycles/C-1'); await row(page, 'Ana Reyes').getByRole('link').first().click();
  for (const [group, file] of [['Self', 'Self'], ['Manager', 'Manager']]) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Download ${group} evaluation as PDF` }).click()]);
    expect(dl.suggestedFilename()).toBe(`PEA-SS-1001-FY2025-${file}-evaluation.pdf`);
  }
});

test('HR manages the running cycle and exports results', async ({ page }) => {
  await signIn(page, 'Elena Park');
  await page.goto('/admin/cycles/C-2');
  await page.getByRole('button', { name: 'Confirm for managers' }).click();
  await dialog(page).getByRole('button', { name: 'Confirm' }).click();
  await toast(page, '2 employees confirmed.');
  await expect(page.getByRole('button', { name: 'Close cycle' })).toBeDisabled();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(page.getByRole('region', { name: 'Progress by team' }).locator('tbody tr', { hasText: 'Marco Lim' })).toContainText('of 4');
  await page.getByRole('button', { name: 'End evaluations now' }).click();
  await dialog(page).getByRole('button', { name: 'End evaluations' }).click();
  await expect(page.getByText('Overdue manager evaluations:')).toBeVisible();
});

test('HR Level 1 is limited and cannot open anonymous forms', async ({ page }) => {
  await signIn(page, 'Dana Cruz');
  await page.goto('/admin/cycles/C-2');
  const people = page.getByRole('region', { name: 'Employees', exact: true });
  await expect(people.locator('tbody tr', { hasText: 'Elena Park' })).toContainText('No access');
  await people.locator('tbody tr', { hasText: 'Ben Santos' }).getByRole('link').click();
  await expect(page.getByText('Only HR Level 3 can open them.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Open Peers form/ })).toHaveCount(0);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
});

test('HR builds and publishes a form', async ({ page }) => {
  await signIn(page, 'Elena Park');
  await menu(page, 'Admin'); await page.getByRole('link', { name: 'Forms' }).click();
  await page.getByRole('link', { name: 'New form' }).click();
  await page.getByLabel(/Form name/).fill('Support Team Form');
  await page.getByLabel(/Section 1\b/).first().fill('Customer care');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('alert')).toContainText('needs text');
  await expect(page.getByLabel('Section 1 question 1', { exact: true })).toBeVisible();
  await page.getByLabel('Section 1 question 1', { exact: true }).fill('Responds to customers quickly');
  await page.getByRole('button', { name: 'Publish' }).click();
  await toast(page, 'Version 1 published.');
  await expect(row(page, 'Support Team Form')).toHaveCount(1);
  await expect(row(page, 'Support Team Form')).toContainText('Published');
});

test('System Admin syncs data and searches the log', async ({ page }) => {
  await signIn(page, 'Ines Salazar');
  await page.goto('/admin/system');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await toast(page, 'Sync complete (simulated).');
  await page.getByPlaceholder('Search by person or action').fill('Rating Changed');
  await expect(row(page, 'Rating Changed').first()).toContainText('Tomas Villar');
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('phone: drawer menu works and no page scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const check = async (urls: string[]) => { for (const url of urls) {
    await page.goto(url); await expect(page.locator('h1')).toBeVisible(); await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(375);
  } };
  await check(['/login']);
  await signIn(page, 'Tomas Villar');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.locator('.nav a', { hasText: 'Approvals' }).click();
  await expect(page.getByRole('heading', { name: 'Approvals' })).toBeVisible();
  const open = await page.evaluate(async () => (await (await fetch('/api/tasks', { headers: { Authorization: `Bearer ${sessionStorage.getItem('pea.token')}` } })).json()).evaluations[0]?.id);
  await check(['/tasks', ...(open ? [`/tasks/${open}`] : []), '/results', '/team', '/approvals']); await signOut(page);
  await signIn(page, 'Elena Park'); await check(['/admin/cycles', '/admin/cycles/new', '/admin/cycles/C-2', '/admin/forms', '/admin/forms/F-1']); await signOut(page);
  await signIn(page, 'Ines Salazar'); await check(['/admin/system']);
});
