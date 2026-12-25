<div align="center">

<a href="https://puffcheek.com">
<img src=".github/picture.png" alt="Puffcheek: 100+ APIs, one key. Most work right away. For the rest, add your own API keys. They stay encrypted." width="860">
</a>

[![Website](https://img.shields.io/badge/website-puffcheek.com-111?style=flat-square&labelColor=555)](https://puffcheek.com) [![Tests](https://img.shields.io/github/actions/workflow/status/davidsloiko/puffcheek/test.yml?style=flat-square&label=tests&labelColor=555)](https://github.com/davidsloiko/puffcheek/actions/workflows/test.yml) [![Site runs this code](https://img.shields.io/github/actions/workflow/status/davidsloiko/puffcheek/live.yml?style=flat-square&label=site%20runs%20this%20code&labelColor=555)](https://github.com/davidsloiko/puffcheek/actions/workflows/live.yml) [![Dependencies](https://img.shields.io/badge/runtime_dependencies-none-111?style=flat-square&labelColor=555)](package.json) [![License](https://img.shields.io/badge/license-MIT-111?style=flat-square&labelColor=555)](LICENSE)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/davidsloiko/puffcheek)

</div>

Puffcheek stands in front of each API. Follow the API's own docs, with two changes, the address and the key:

```diff
- curl "https://api.stlouisfed.org/fred/series?series_id=GDP&api_key=YOUR_FRED_KEY"
+ curl "https://via.puffcheek.com/api.stlouisfed.org/fred/series?series_id=GDP" \
+   -H "Authorization: Bearer YOUR_PUFFCHEEK_KEY"
```

The real key is added on the way through, and the API's answer comes back unchanged. That means there's nothing to update here when an API adds something new.

72 of the 106 APIs work without any key, so you can start right away. If you use an AI agent, have it read [puffcheek.com/llms.txt](https://puffcheek.com/llms.txt). **[Get started](https://puffcheek.com/new)** to add your own keys for the rest. We don't ask for a name or an email.

## The APIs

| | |
| --- | --- |
| **Companies** | [Companies House](https://puffcheek.com/companies-house), [SEC](https://puffcheek.com/sec), [GLEIF](https://puffcheek.com/gleif), [Annuaire des Entreprises](https://puffcheek.com/annuaire-entreprises), [Y Combinator](https://puffcheek.com/y-combinator), [ProPublica Nonprofits](https://puffcheek.com/propublica-nonprofits), [IRS Charities](https://puffcheek.com/irs-charities), [OpenCorporates](https://puffcheek.com/opencorporates), [SBA Small Businesses](https://puffcheek.com/sba), [US DOT](https://puffcheek.com/dot), [OpenSanctions](https://puffcheek.com/opensanctions), [Trade.gov Screening](https://puffcheek.com/trade-gov), [AWS Partners](https://puffcheek.com/aws-partners), [Microsoft Partners](https://puffcheek.com/microsoft-partners), [Salesforce AppExchange](https://puffcheek.com/salesforce-appexchange) |
| **Money** | [FRED](https://puffcheek.com/fred), [World Bank](https://puffcheek.com/world-bank), [BLS](https://puffcheek.com/bls), [BEA](https://puffcheek.com/bea), [US Census](https://puffcheek.com/census), [FDIC](https://puffcheek.com/fdic), [NCUA Credit Unions](https://puffcheek.com/ncua), [CFPB](https://puffcheek.com/cfpb), [FINRA BrokerCheck](https://puffcheek.com/finra) |
| **Government** | [USAspending](https://puffcheek.com/usaspending), [SAM.gov](https://puffcheek.com/sam-gov), [Grants.gov](https://puffcheek.com/grants-gov), [TED](https://puffcheek.com/ted), [GSA CALC](https://puffcheek.com/gsa-calc), [Data.gov](https://puffcheek.com/data-gov), [Socrata](https://puffcheek.com/socrata), [NYC Open Data](https://puffcheek.com/nyc-open-data), [Texas Open Data](https://puffcheek.com/texas-open-data), [USAC](https://puffcheek.com/usac), [OpenFEMA](https://puffcheek.com/openfema), [OpenFEC](https://puffcheek.com/openfec), [LDA.gov Lobbying](https://puffcheek.com/lobbying), [USAJOBS](https://puffcheek.com/usajobs), [Dot-gov Domains](https://puffcheek.com/dotgov) |
| **Law** | [Federal Register](https://puffcheek.com/federal-register), [Regulations.gov](https://puffcheek.com/regulations-gov), [CourtListener](https://puffcheek.com/courtlistener), [USPTO](https://puffcheek.com/uspto), [FTC Mergers](https://puffcheek.com/ftc), [FCC Comments](https://puffcheek.com/fcc-comments), [OSHA & Labor](https://puffcheek.com/osha) |
| **Health** | [openFDA](https://puffcheek.com/openfda), [FDA Inspections](https://puffcheek.com/fda-inspections), [ClinicalTrials.gov](https://puffcheek.com/clinicaltrials), [PubMed](https://puffcheek.com/pubmed), [DailyMed](https://puffcheek.com/dailymed), [GUDID Devices](https://puffcheek.com/gudid), [CMS](https://puffcheek.com/cms), [Hospital Software](https://puffcheek.com/hospital-software), [FindTreatment.gov](https://puffcheek.com/findtreatment), [Open Food Facts](https://puffcheek.com/open-food-facts), [USDA Food](https://puffcheek.com/usda), [CPSC Recalls](https://puffcheek.com/cpsc) |
| **Research** | [Wikidata](https://puffcheek.com/wikidata), [OpenAlex](https://puffcheek.com/openalex), [Crossref](https://puffcheek.com/crossref), [ORCID](https://puffcheek.com/orcid), [NIH RePORTER](https://puffcheek.com/nih), [NSF Awards](https://puffcheek.com/nsf), [College Scorecard](https://puffcheek.com/college-scorecard), [Education Data](https://puffcheek.com/education-data), [Valyu](https://puffcheek.com/valyu) |
| **Internet** | [Shodan](https://puffcheek.com/shodan), [Censys](https://puffcheek.com/censys), [NVD](https://puffcheek.com/nvd), [CISA KEV](https://puffcheek.com/cisa-kev), [endoflife.date](https://puffcheek.com/endoflife), [urlscan.io](https://puffcheek.com/urlscan), [Cert Spotter](https://puffcheek.com/cert-spotter), [RDAP](https://puffcheek.com/rdap), [Google DNS](https://puffcheek.com/google-dns), [RIPEstat](https://puffcheek.com/ripestat), [PeeringDB](https://puffcheek.com/peeringdb), [Tranco](https://puffcheek.com/tranco), [FedRAMP](https://puffcheek.com/fedramp), [Exa](https://puffcheek.com/exa), [DataForSEO](https://puffcheek.com/dataforseo) |
| **Places** | [OpenStreetMap](https://puffcheek.com/openstreetmap), [National Weather Service](https://puffcheek.com/weather), [NOAA Climate](https://puffcheek.com/noaa-climate), [ArcGIS Hub](https://puffcheek.com/arcgis), [EPA](https://puffcheek.com/epa), [EIA](https://puffcheek.com/eia), [NLR (formerly NREL)](https://puffcheek.com/nlr), [NYSERDA Contractors](https://puffcheek.com/nyserda) |
| **Software** | [GitHub](https://puffcheek.com/github), [Hugging Face](https://puffcheek.com/hugging-face), [Gemini](https://puffcheek.com/gemini), [WordPress.org](https://puffcheek.com/wordpress-org), [Firefox Add-ons](https://puffcheek.com/firefox-addons), [VS Code Marketplace](https://puffcheek.com/vs-code), [Atlassian Marketplace](https://puffcheek.com/atlassian), [Porkbun](https://puffcheek.com/porkbun) |
| **Media** | [Internet Archive](https://puffcheek.com/internet-archive), [Common Crawl](https://puffcheek.com/common-crawl), [Jina Reader](https://puffcheek.com/jina), [YouTube](https://puffcheek.com/youtube), [Podcast Index](https://puffcheek.com/podcast-index), [Ticketmaster](https://puffcheek.com/ticketmaster), [Luma](https://puffcheek.com/luma), [JobsIreland](https://puffcheek.com/jobsireland) |

Missing one? [Suggest it](https://github.com/davidsloiko/puffcheek/issues/new?title=Add+an+API:+).

## Who can read your API keys?

| | |
| --- | --- |
| **Your app or AI agent** | No. It gets a Puffcheek key, which can make calls and nothing else. You can revoke it. |
| **Someone who steals the database** | No. Your browser encrypts each key before sending it, and what unlocks it isn't in there. |
| **Whoever runs the server** | Only during a call. The server needs the real key for a moment, so its owner could change the code to keep it. |
| **The API it's for** | Yes. It's their key, and nobody else is sent it. |

An API key that you choose to share is different. Other people use it when you're not there, so the server can open it by itself. Nobody else sees it. For a paid API, each call costs the other person what the API says it cost, and that goes to you as credits, up to a monthly limit you set.

A Puffcheek key can still do whatever your API keys allow, so use API keys with few permissions. [How it works](https://puffcheek.com/how) has the details and the limits.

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
| [public/vault.js](public/vault.js) | 97 | Makes keys, and encrypts API keys with them. Your browser and the server run this same file |
| [account.ts](account.ts) | 312 | Stores and removes what's in an account |
| [proxy.ts](proxy.ts) | 276 | Adds the real key to a call and passes it on |
| [worker.ts](worker.ts) | 182 | Decides what each address does |
| [billing.ts](billing.ts) | 362 | Credits, through Stripe. Off unless you set STRIPE_KEY |
| [public/fee.js](public/fee.js) | 5 | What a top-up costs, the same in your browser and on the server |
| [public/passkey.js](public/passkey.js) | 93 | Turns a passkey into the secret that logs you in |
| [send.ts](send.ts) | 104 | Puts the key where the API reads it, and sends the call |
| [borrow.ts](borrow.ts) | 192 | Makes a call with someone's shared key, and works out its cost |
| [shares.ts](shares.ts) | 210 | API keys that people share. Off unless you set STRIPE_KEY and SHARE_KEY |
| [calls.ts](calls.ts) | 27 | Remembers calls, and forgets them after 30 days |
| [apis.ts](apis.ts) | 1574 | The list of APIs |
| [guide.ts](guide.ts) | 57 | What agents read |
| [pages.ts](pages.ts) | 492 | The website |
| [ui.ts](ui.ts) | 234 | The parts its pages share |
| [icons.ts](icons.ts) | 110 | The icons |
| [art.ts](art.ts) | 42 | The logo |
| [public/app.js](public/app.js) | 95 | Starts the website in your browser |
| [public/session.js](public/session.js) | 198 | Logs you in, and loads and saves your account |
| [public/entry.js](public/entry.js) | 106 | The log in and sign up window |
| [public/list.js](public/list.js) | 332 | The list of APIs: search, categories and opening them |
| [public/calls.js](public/calls.js) | 192 | Edits an example call, sends it and shows the answer |
| [public/keys.js](public/keys.js) | 155 | Adds and removes your API keys |
| [public/marks.js](public/marks.js) | 122 | Notes and favorites |
| [public/account.js](public/account.js) | 413 | The account page |
| [public/agents.js](public/agents.js) | 105 | Makes, shows and changes Puffcheek keys |
| [public/dialogs.js](public/dialogs.js) | 194 | Windows, forms and copying |
| [public/back.js](public/back.js) | 42 | Makes the back button close a popup first |
| [public/motion.js](public/motion.js) | 141 | Everything that moves |
| [public/fold.js](public/fold.js) | 89 | Opens and closes APIs and answers in the list |
| [public/info.js](public/info.js) | 30 | The small cards that explain things |
| [public/tools.js](public/tools.js) | 100 | Dates, amounts and other small helpers |
| [public/head.js](public/head.js) | 22 | Runs first, so nothing jumps while a page loads |
| [live.ts](live.ts) | 84 | Compares this code with what's running |

[site.test.ts](site.test.ts) shows what each promise above means in practice. Run it with `bun test`.

This repository is updated by the same job that deploys puffcheek.com, from the same files.
