<div align="center">

<a href="https://puffcheek.com">
<img src=".github/picture.png" alt="Puffcheek: One key for 180+ APIs. Your own API keys stay encrypted." width="860">
</a>

[![Website](https://img.shields.io/badge/website-puffcheek.com-111?style=flat-square&labelColor=555)](https://puffcheek.com) [![Tests](https://img.shields.io/github/actions/workflow/status/davidsloiko/puffcheek/test.yml?style=flat-square&label=tests&labelColor=555)](https://github.com/davidsloiko/puffcheek/actions/workflows/test.yml) [![Site runs this code](https://img.shields.io/github/actions/workflow/status/davidsloiko/puffcheek/live.yml?style=flat-square&label=site%20runs%20this%20code&labelColor=555)](https://github.com/davidsloiko/puffcheek/actions/workflows/live.yml) [![Dependencies](https://img.shields.io/badge/runtime_dependencies-none-111?style=flat-square&labelColor=555)](package.json) [![License](https://img.shields.io/badge/license-MIT-111?style=flat-square&labelColor=555)](LICENSE)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/davidsloiko/puffcheek)

</div>

Puffcheek stands in front of each API. Follow the API's own docs, with two changes, the address and the key:

```diff
- curl "https://api.stlouisfed.org/fred/series?series_id=GDP&api_key=YOUR_FRED_KEY"
+ curl "https://api.puffcheek.com/api.stlouisfed.org/fred/series?series_id=GDP" \
+   -H "Authorization: Bearer YOUR_PUFFCHEEK_KEY"
```

The real key is added on the way through, and the API's answer comes back unchanged. That means there's nothing to update here when an API adds something new.

74 of the 184 APIs work without any key, so you can start right away. If you use an AI agent, have it read [puffcheek.com/llms.txt](https://puffcheek.com/llms.txt). **[Get started](https://puffcheek.com/new)** to add your own keys for the rest. We don't ask for a name or an email.

## The APIs

| | |
| --- | --- |
| **AI** | [Hugging Face](https://puffcheek.com/hugging-face), [Gemini](https://puffcheek.com/gemini), [OpenAI](https://puffcheek.com/openai), [Anthropic](https://puffcheek.com/anthropic), [OpenRouter](https://puffcheek.com/openrouter), [Mistral](https://puffcheek.com/mistral), [Groq](https://puffcheek.com/groq), [DeepSeek](https://puffcheek.com/deepseek), [xAI](https://puffcheek.com/xai), [Replicate](https://puffcheek.com/replicate), [ElevenLabs](https://puffcheek.com/elevenlabs), [Deepgram](https://puffcheek.com/deepgram), [AssemblyAI](https://puffcheek.com/assemblyai), [DeepL](https://puffcheek.com/deepl) |
| **Search** | [Exa](https://puffcheek.com/exa), [DataForSEO](https://puffcheek.com/dataforseo), [Valyu](https://puffcheek.com/valyu), [Jina Reader](https://puffcheek.com/jina), [Tavily](https://puffcheek.com/tavily), [Serper](https://puffcheek.com/serper), [SerpApi](https://puffcheek.com/serpapi), [SearchApi](https://puffcheek.com/searchapi), [Brave Search](https://puffcheek.com/brave-search), [You.com](https://puffcheek.com/you), [Linkup](https://puffcheek.com/linkup), [Parallel](https://puffcheek.com/parallel), [Perplexity](https://puffcheek.com/perplexity), [Firecrawl](https://puffcheek.com/firecrawl), [Olostep](https://puffcheek.com/olostep), [ScrapeGraphAI](https://puffcheek.com/scrapegraphai), [Spider](https://puffcheek.com/spider), [Bright Data](https://puffcheek.com/bright-data), [Apify](https://puffcheek.com/apify), [Diffbot](https://puffcheek.com/diffbot), [Semrush](https://puffcheek.com/semrush), [Ahrefs](https://puffcheek.com/ahrefs), [Moz](https://puffcheek.com/moz), [Majestic](https://puffcheek.com/majestic), [SE Ranking](https://puffcheek.com/se-ranking), [SpyFu](https://puffcheek.com/spyfu) |
| **Companies** | [Companies House](https://puffcheek.com/companies-house), [SEC](https://puffcheek.com/sec), [GLEIF](https://puffcheek.com/gleif), [Annuaire des Entreprises](https://puffcheek.com/annuaire-entreprises), [Y Combinator](https://puffcheek.com/y-combinator), [ProPublica Nonprofits](https://puffcheek.com/propublica-nonprofits), [IRS Charities](https://puffcheek.com/irs-charities), [OpenCorporates](https://puffcheek.com/opencorporates), [SBA Small Businesses](https://puffcheek.com/sba), [US DOT](https://puffcheek.com/dot), [OpenSanctions](https://puffcheek.com/opensanctions), [Trade.gov Screening](https://puffcheek.com/trade-gov), [AWS Partners](https://puffcheek.com/aws-partners), [Microsoft Partners](https://puffcheek.com/microsoft-partners), [Salesforce AppExchange](https://puffcheek.com/salesforce-appexchange), [Crunchbase](https://puffcheek.com/crunchbase), [Coresignal](https://puffcheek.com/coresignal), [TheirStack](https://puffcheek.com/theirstack), [CompanyEnrich](https://puffcheek.com/companyenrich), [Context.dev](https://puffcheek.com/context-dev), [Ocean.io](https://puffcheek.com/ocean-io) |
| **People** | [Apollo](https://puffcheek.com/apollo), [Hunter](https://puffcheek.com/hunter), [People Data Labs](https://puffcheek.com/people-data-labs), [Lusha](https://puffcheek.com/lusha), [Findymail](https://puffcheek.com/findymail), [Anymail Finder](https://puffcheek.com/anymailfinder), [LeadMagic](https://puffcheek.com/leadmagic), [Prospeo](https://puffcheek.com/prospeo), [Dropcontact](https://puffcheek.com/dropcontact), [Tomba](https://puffcheek.com/tomba), [ZeroBounce](https://puffcheek.com/zerobounce), [MillionVerifier](https://puffcheek.com/millionverifier) |
| **Money** | [FRED](https://puffcheek.com/fred), [World Bank](https://puffcheek.com/world-bank), [BLS](https://puffcheek.com/bls), [BEA](https://puffcheek.com/bea), [US Census](https://puffcheek.com/census), [FDIC](https://puffcheek.com/fdic), [NCUA Credit Unions](https://puffcheek.com/ncua), [CFPB](https://puffcheek.com/cfpb), [FINRA BrokerCheck](https://puffcheek.com/finra), [Alpha Vantage](https://puffcheek.com/alpha-vantage), [Finnhub](https://puffcheek.com/finnhub), [Twelve Data](https://puffcheek.com/twelve-data), [Massive](https://puffcheek.com/massive), [EODHD](https://puffcheek.com/eodhd), [Marketstack](https://puffcheek.com/marketstack), [Tiingo](https://puffcheek.com/tiingo), [FMP](https://puffcheek.com/fmp), [Financial Datasets](https://puffcheek.com/financial-datasets), [CoinGecko](https://puffcheek.com/coingecko) |
| **Government** | [USAspending](https://puffcheek.com/usaspending), [SAM.gov](https://puffcheek.com/sam-gov), [Grants.gov](https://puffcheek.com/grants-gov), [TED](https://puffcheek.com/ted), [GSA CALC](https://puffcheek.com/gsa-calc), [Data.gov](https://puffcheek.com/data-gov), [Socrata](https://puffcheek.com/socrata), [NYC Open Data](https://puffcheek.com/nyc-open-data), [Texas Open Data](https://puffcheek.com/texas-open-data), [USAC](https://puffcheek.com/usac), [OpenFEMA](https://puffcheek.com/openfema), [OpenFEC](https://puffcheek.com/openfec), [LDA.gov Lobbying](https://puffcheek.com/lobbying), [USAJOBS](https://puffcheek.com/usajobs), [Dot-gov Domains](https://puffcheek.com/dotgov) |
| **Law** | [Federal Register](https://puffcheek.com/federal-register), [Regulations.gov](https://puffcheek.com/regulations-gov), [CourtListener](https://puffcheek.com/courtlistener), [USPTO](https://puffcheek.com/uspto), [FTC Mergers](https://puffcheek.com/ftc), [FCC Comments](https://puffcheek.com/fcc-comments), [OSHA & Labor](https://puffcheek.com/osha) |
| **Health** | [openFDA](https://puffcheek.com/openfda), [FDA Inspections](https://puffcheek.com/fda-inspections), [ClinicalTrials.gov](https://puffcheek.com/clinicaltrials), [PubMed](https://puffcheek.com/pubmed), [DailyMed](https://puffcheek.com/dailymed), [GUDID Devices](https://puffcheek.com/gudid), [CMS](https://puffcheek.com/cms), [Hospital Software](https://puffcheek.com/hospital-software), [FindTreatment.gov](https://puffcheek.com/findtreatment), [Open Food Facts](https://puffcheek.com/open-food-facts), [USDA Food](https://puffcheek.com/usda), [CPSC Recalls](https://puffcheek.com/cpsc) |
| **Research** | [Wikidata](https://puffcheek.com/wikidata), [OpenAlex](https://puffcheek.com/openalex), [Crossref](https://puffcheek.com/crossref), [ORCID](https://puffcheek.com/orcid), [NIH RePORTER](https://puffcheek.com/nih), [NSF Awards](https://puffcheek.com/nsf), [College Scorecard](https://puffcheek.com/college-scorecard), [Education Data](https://puffcheek.com/education-data) |
| **Internet** | [Shodan](https://puffcheek.com/shodan), [Censys](https://puffcheek.com/censys), [NVD](https://puffcheek.com/nvd), [CISA KEV](https://puffcheek.com/cisa-kev), [endoflife.date](https://puffcheek.com/endoflife), [urlscan.io](https://puffcheek.com/urlscan), [Cert Spotter](https://puffcheek.com/cert-spotter), [RDAP](https://puffcheek.com/rdap), [Google DNS](https://puffcheek.com/google-dns), [RIPEstat](https://puffcheek.com/ripestat), [PeeringDB](https://puffcheek.com/peeringdb), [Tranco](https://puffcheek.com/tranco), [FedRAMP](https://puffcheek.com/fedramp), [IPinfo](https://puffcheek.com/ipinfo), [BuiltWith](https://puffcheek.com/builtwith) |
| **Places** | [OpenStreetMap](https://puffcheek.com/openstreetmap), [National Weather Service](https://puffcheek.com/weather), [NOAA Climate](https://puffcheek.com/noaa-climate), [ArcGIS Hub](https://puffcheek.com/arcgis), [EPA](https://puffcheek.com/epa), [EIA](https://puffcheek.com/eia), [NLR (formerly NREL)](https://puffcheek.com/nlr), [NYSERDA Contractors](https://puffcheek.com/nyserda) |
| **Software** | [GitHub](https://puffcheek.com/github), [WordPress.org](https://puffcheek.com/wordpress-org), [Firefox Add-ons](https://puffcheek.com/firefox-addons), [VS Code Marketplace](https://puffcheek.com/vs-code), [Atlassian Marketplace](https://puffcheek.com/atlassian), [Porkbun](https://puffcheek.com/porkbun), [Stripe](https://puffcheek.com/stripe), [Cal.com](https://puffcheek.com/cal-com), [Notion](https://puffcheek.com/notion), [Linear](https://puffcheek.com/linear), [Slack](https://puffcheek.com/slack), [Airtable](https://puffcheek.com/airtable), [HubSpot](https://puffcheek.com/hubspot), [Instantly](https://puffcheek.com/instantly), [Resend](https://puffcheek.com/resend), [Cloudflare](https://puffcheek.com/cloudflare), [Vercel](https://puffcheek.com/vercel), [Healthchecks.io](https://puffcheek.com/healthchecks) |
| **Media** | [Internet Archive](https://puffcheek.com/internet-archive), [Common Crawl](https://puffcheek.com/common-crawl), [YouTube](https://puffcheek.com/youtube), [Podcast Index](https://puffcheek.com/podcast-index), [Ticketmaster](https://puffcheek.com/ticketmaster), [Luma](https://puffcheek.com/luma), [JobsIreland](https://puffcheek.com/jobsireland), [ScrapeCreators](https://puffcheek.com/scrapecreators), [X](https://puffcheek.com/x) |

Missing one? [Suggest it](https://github.com/davidsloiko/puffcheek/issues/new?title=Add+an+API:+).

## Who can read your API keys?

| | |
| --- | --- |
| **Your app or AI agent** | No. It gets a Puffcheek key, which can make calls and nothing else. You can revoke it. |
| **Someone who steals the database** | No. Your browser encrypts each key before sending it, and what unlocks it isn't in there. |
| **Whoever runs the server** | Only during a call. The server needs the real key for a moment, so its owner could change the code to keep it. |
| **The API it's for** | Yes. It's their key, and nobody else is sent it. |

An API key that you let others use is different. The server can open it by itself, because it also works when you're not there. Nobody else sees it. You set the price and a monthly limit, and you earn credits.

A Puffcheek key can still do whatever your API keys allow, so use API keys with few permissions. [Security](https://puffcheek.com/security) has the details and the limits.

## Is this the code that's running?

After every release, [a public check](https://github.com/davidsloiko/puffcheek/actions/workflows/live.yml) asks Cloudflare which code answers for puffcheek.com, builds this repository, and compares the two byte for byte. It does the same for the scripts your browser gets. You can read every run, and [live.ts](live.ts) is all it does.

It's strong evidence, not proof. It only looks when it runs, and it relies on GitHub and Cloudflare answering honestly.

## Run your own

The button at the top copies this repository to your GitHub, creates the database, and deploys it to your own Cloudflare account.

Credits and shared keys are off in your copy. To turn them on, add the secrets `STRIPE_KEY`, `STRIPE_WEBHOOK_SECRET` and `SHARE_KEY`, which is 32 random bytes in base64url.

To try it on your computer:

```sh
npm install
npm run dev
```

## Read the code

There are no packages to look through, only these files:

| File | Lines | What it does |
| --- | --: | --- |
| [public/vault.js](public/vault.js) | 101 | Makes keys, and encrypts API keys with them. Your browser and the server run this same file |
| [proxy.ts](proxy.ts) | 273 | Takes a call, adds the real key and passes it on |
| [send.ts](send.ts) | 108 | Puts the key where the API reads it, and sends the call |
| [hiding.ts](hiding.ts) | 63 | Hides the real key if an API's answer repeats it |
| [account.ts](account.ts) | 316 | Stores and removes what's in an account |
| [agents.ts](agents.ts) | 144 | Stores Puffcheek keys, and the links that hand them over |
| [worker.ts](worker.ts) | 186 | Decides what each address does |
| [environment.ts](environment.ts) | 56 | The database, and what every other file needs from it |
| [apis.ts](apis.ts) | 2794 | The list of APIs |
| [catalog.ts](catalog.ts) | 106 | Finds an API in that list, and what a call to it may do |
| [attempt.ts](attempt.ts) | 52 | The Try it button |
| [guide.ts](guide.ts) | 96 | What agents read |
| [public/passkey.js](public/passkey.js) | 93 | Turns a passkey into the secret that logs you in |
| [calls.ts](calls.ts) | 40 | Remembers calls, and forgets them after 30 days |
| [shares.ts](shares.ts) | 222 | API keys that others can use. Off unless you set STRIPE_KEY and SHARE_KEY |
| [borrow.ts](borrow.ts) | 257 | Makes a call with someone else's key, and works out its cost |
| [credits.ts](credits.ts) | 114 | Sets credits aside for a call, then moves what it cost |
| [stripe.ts](stripe.ts) | 284 | Buys credits. Off unless you set STRIPE_KEY |
| [public/prices.js](public/prices.js) | 52 | Prices, limits and reading amounts, the same in your browser and on the server |
| [site.ts](site.ts) | 38 | Names and addresses |
| [pages.ts](pages.ts) | 352 | The website |
| [ui.ts](ui.ts) | 250 | The parts its pages share |
| [icons.ts](icons.ts) | 133 | The icons |
| [checks.ts](checks.ts) | 59 | Asks GitHub whether the site still matches this code |
| [art.ts](art.ts) | 24 | The hamster and the name |
| [cheek.ts](cheek.ts) | 90 | Picks the logos in the hamster's cheek |
| [public/app.js](public/app.js) | 82 | Starts the website in your browser |
| [public/session.js](public/session.js) | 206 | Logs you in, and loads and saves your account |
| [public/entry.js](public/entry.js) | 106 | The log in and sign up window |
| [public/list.js](public/list.js) | 346 | The list of APIs: search, categories and opening them |
| [public/calls.js](public/calls.js) | 196 | Edits an example call, sends it and shows the answer |
| [public/keys.js](public/keys.js) | 355 | Adds and removes your API keys |
| [public/marks.js](public/marks.js) | 123 | Notes and favorites |
| [public/account.js](public/account.js) | 359 | The account page |
| [public/agents.js](public/agents.js) | 164 | Makes, shows and changes Puffcheek keys |
| [public/dialogs.js](public/dialogs.js) | 194 | Windows, forms and copying |
| [public/back.js](public/back.js) | 54 | Makes the back button close a popup first |
| [public/motion.js](public/motion.js) | 141 | Everything that moves |
| [public/fold.js](public/fold.js) | 89 | Opens and closes APIs and answers in the list |
| [public/info.js](public/info.js) | 34 | The small cards that explain things |
| [public/menu.js](public/menu.js) | 29 | The menu next to a button |
| [public/tools.js](public/tools.js) | 80 | Dates and other small helpers |
| [public/head.js](public/head.js) | 22 | Runs first, so nothing jumps while a page loads |
| [live.ts](live.ts) | 84 | Compares this code with what's running |

The files that end in `.test.ts` show what each promise above means in practice. Run them with `bun test`.

This repository is updated by the same job that deploys puffcheek.com, from the same files.
