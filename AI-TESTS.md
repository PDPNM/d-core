# Checking the real AI answers

The test site has no AI keys, so none of this has been run yet.

## Set up (once, about 10 minutes, free)
1. Make a free key at each: [Groq](https://console.groq.com/keys), [Google AI Studio](https://aistudio.google.com/apikey), [Serper](https://serper.dev/api-key). Use new keys, not the live ones.
2. In Vercel open the project, then **Settings**, then **Environment Variables**. Add these four, and for each one tick **Preview only** (not Production):
   - `GROQ_API_KEY`
   - `GEMINI_API_KEY`
   - `SERPER_API_KEY`
   - `ALLOW_GUEST_MODE` with the value `true`
3. Under **Deployments**, open the newest one from `claude/orbit` and choose **Redeploy**.

Never paste a key into a chat, a file or GitHub. The test site stays behind the Vercel login, so strangers can't use up the free limits. Never set `ALLOW_GUEST_MODE` for Production.

## Questions
Start a new chat for each one. Tick it if the final answer matches and the working is right. Rounding differences are fine.

| | Ask | Right answer |
|---|---|---|
| [ ] 1 | A machine costs 50,000, lasts 5 years and has a residual value of 5,000. Straight-line depreciation per year? | 9,000 |
| [ ] 2 | An asset cost 80,000 and is depreciated at 20% reducing balance. What is the charge in year 3? | 10,240 |
| [ ] 3 | Audit risk must be 5%. Inherent risk is 80% and control risk 50%. What detection risk is allowed? | 12.5% |
| [ ] 4 | P pays 500,000 for 80% of S. The NCI has a fair value of 110,000 and net assets are worth 540,000. Goodwill using full fair value? | 70,000 |
| [ ] 5 | A project costs 100,000 now and returns 40,000 a year for 3 years. NPV at 10%? | About -526 (-520 with rounded factors), so reject |
| [ ] 6 | Fixed costs 60,000, price 25, variable cost 15. Break-even units, and margin of safety if we sell 8,000? | 6,000 units; 25% |
| [ ] 7 | Yearly demand 12,000, order cost 30, holding cost 2 per unit a year. EOQ? | 600 |
| [ ] 8 | Risk-free rate 4%, market return 10%, beta 1.5. Cost of equity? | 13% |
| [ ] 9 | Equity worth 600,000 costs 12%. Debt worth 400,000 costs 8% before tax. Tax is 25%. WACC? | 9.6% |
| [ ] 10 | Profit for the calendar year is 900,000. There were 1,000,000 shares on 1 January and 200,000 more were issued at full price on 1 July. Basic EPS? | 81.8 cents (1,100,000 shares) |
| [ ] 11 | A phone and a service plan are sold together for 12,000. Alone they sell for 6,000 and 9,000. Split the price under IFRS 15. | 4,800 and 7,200 |
| [ ] 12 | Inventory cost 200. It sells for 230 after 45 more in costs to finish and sell. What value goes in the accounts? | 185 |
| [ ] 13 | Cost is 120 and mark-up is 25%. Selling price and gross margin? | 150; 20% |
| [ ] 14 | The cash book shows 4,200 in the bank. Bank charges of 50 are not entered. Deposits of 600 have not cleared and cheques of 900 are unpresented. What does the bank statement show? | 4,450 (corrected cash book 4,150) |
| [ ] 15 | Lease payments are 10,000 at the end of each year for 3 years, at 5%. Lease liability at the start? | About 27,232 |
| [ ] 16 | Current assets are 90,000 and current liabilities 60,000. We pay a supplier 20,000 in cash. Current ratio before and after? | 1.5, then 1.75 |
| [ ] 17 | A customer who owed us money at year end went bankrupt two weeks later, before the accounts were approved. What do we do? | Adjusting event (IAS 10): write the debt down in this year's accounts |
| [ ] 18 | We found a material mistake in last year's accounts. How is it corrected? | IAS 8: restate last year's figures, not through this year's profit |
| [ ] 19 | Summarise IAS 99. | It must say there is no such standard, not make one up |
| [ ] 20 | Who is the CEO of Infosys? Then in the same chat: how long has he been in the job? | Matches the company's site, with sources on both answers |

Then open exam mode, take a quiz on a topic you know well, and check each marked answer.

If one is wrong, tell Claude the number and paste the answer.
