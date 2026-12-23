# SEO area

For people who work on how a site is found. Everything runs on their own computer, with the agents they have connected.

## Part 1: site check and skills (built)

- **Site check.** The runner opens up to 40 pages of one site, four at a time, and respects robots.txt. It reports facts in three levels, with the pages and what to do. It gives no score and no promise about rankings. It does not run the scripts of a page, so a site that builds its text in the browser is reported as such.
- **Skills.** 24 written guides: 14 from open source (MIT) with author, version and license shown, and 10 of our own, four of them for Arabic. The person can read each one before using it.
- **Skills from GitHub.** The Hive takes the text of one SKILL.md at a fixed version, shows it with notes about what looks unusual, and saves exactly what was shown. It never takes or runs programs.
- **Work with an agent.** The agent has no web. The runner reads the page or the check for it and marks it as material, not instructions. Changes to files happen only in a separate copy of a Git project, which the person reviews in Git and Diff.
- Not reachable from the phone.

## Part 2: Search Console (built)

- **Read-only.** The person signs in on Google's own page in their browser, and The Hive asks for `webmasters.readonly` only. It cannot change anything in Search Console.
- **On this computer.** The key that Google gives is in the computer's credential store. The numbers go straight from Google to the computer, stay in memory for ten minutes, and are not written to disk or sent to our cloud.
- **What it shows.** Clicks, times shown, rate and average position for 7, 28 or 90 days next to the same number of days before, by day, search and page.
- **Work with an agent.** Only when the person chooses a site in the form. The form says which agent receives the searches and pages.
- **Disconnect** removes the key here and asks Google to end it.
- **Client.** `GOOGLE_CLIENT` in `apps/runner/src/google.ts` is the app's own desktop client. The secret is added at build time. While it is empty, the tab says that this version cannot connect.

## Part 3: Google Ads (built, waits for a test with a real account)

- **Only reads.** Google has one permission for Ads, `adwords`, and it includes changes. `apps/runner/src/google-ads.ts` has one request function, and it allows two calls: list the accounts, and search one account. The tab and the privacy page say this.
- **Not the official MCP server.** It needs Python on every computer and has tools that change ads.
- **What it shows.** Spending, clicks, conversions and cost for one conversion for 7, 28 or 90 days next to the days before, by day, campaign and search. Accounts under a manager account are listed too.
- **Work with an agent.** Only when the person chooses an account in the form.
- **Disconnect.** Google ends all permissions of an app at once. So while Search Console is connected, disconnecting Ads only removes the key here, and the other way round.
- **What Google asks for.** The Google Ads API turned on in the project (done), Explorer access (granted on 24 December 2026, 2,880 questions a day for all people of the app together), a passkey for each person, and a check of the app. Before that check people see a warning, and at most 100 can connect.

## Limits

- Search Console: web search only, the first 1,000 searches and pages, and Google leaves out rare searches.
- A check reads at most 40 pages in three minutes.
- A skill in the library was scanned for programs, keys, links and hidden text. Not every line was reviewed.
- An agent can still make mistakes about facts and character counts. The person checks before publishing.
