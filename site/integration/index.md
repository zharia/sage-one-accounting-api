---
layout: documentation
title: Integration guide
description: Install the SDK, configure credentials safely and make a first request from a Node.js application.
section: CONSUMER GUIDE
permalink: /integration/
---

This guide gets a Node.js application from package installation to a typed request against Sage One Accounting API 2.0.0.

## Requirements

- Node.js **24 or later**.
- Native ESM. The package does not provide a CommonJS require build.
- A Sage One South Africa company, username/password, developer API key and company ID.
- TypeScript is recommended; plain JavaScript can also consume the package.

## Install

~~~bash
npm install @bytemoney/sage-one-accounting-api
# or
pnpm add @bytemoney/sage-one-accounting-api
# or
yarn add @bytemoney/sage-one-accounting-api
~~~

The current package version is **0.2.0-next.0**, an npm prerelease. Pin the exact version when deploying and treat pre-1.0 upgrades as potentially breaking.

## Construct the client

~~~typescript
import { SageOneClient } from "@bytemoney/sage-one-accounting-api";

const sage = new SageOneClient({
  credentials: {
    username: process.env.SAGE_USERNAME!,
    password: process.env.SAGE_PASSWORD!,
  },
  apiKey: process.env.SAGE_API_KEY!,
  companyId: 12345,
  timeout: 30_000,
  logging: { enabled: true, level: "warn" },
});

const accounts = await sage.accounts.list();
~~~

Client construction performs no network I/O. The SDK does not read environment variables or load .env files implicitly; configuration belongs to the consuming application.

## Make a typed OData query

~~~typescript
import { type Account, odata, SageOneClient } from "@bytemoney/sage-one-accounting-api";

const sage = new SageOneClient({ credentials, apiKey, companyId: 12345 });

const accounts = await sage.accounts.list({
  odata: odata<Account>()
    .filter("Active", "eq", true)
    .orderBy("Name", "asc")
    .top(50),
});
~~~

The query builder helps construct OData expressions and centralises encoding. Support is endpoint-specific: do not assume that every Sage endpoint accepts every OData option.

## Authentication model

The verified authentication mechanism combines:

1. HTTP Basic authentication using the Sage username and password.
2. The developer application API key as the apikey query parameter.
3. Company context using CompanyId where the endpoint is company-scoped.

The company ID can be supplied at client level and overridden per request where appropriate. Credentials and API keys must come from an application secret manager, not source code or committed configuration.

## Errors

The SDK distinguishes its own validation/configuration failures from responses rejected by Sage. Errors preserve useful context such as operation, resource, request ID, cause and (for API errors) the original response.

Never treat a timeout on a financial mutation as proof that Sage did not process the request. Reconcile before considering a resubmission.

## Further integration topics

- [Financial safety and mutation semantics]({{ '/integration/financial-safety/' | relative_url }})
- [Full quick-start source](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/integration/quick-start.md)
- [Authentication reference](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/api/authentication.md)
- [Error handling reference](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/integration/error-handling.md)
- [Production guidelines](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/integration/production-guidelines.md)
