# UK tenders MCP server

Ask your AI assistant about open UK public-sector tenders for software, IT services and digital work.

This is a free [Model Context Protocol](https://modelcontextprotocol.io) server. It works with Claude Desktop, Claude Code, Cursor and any other MCP client. It needs no account and no API key.

Example questions:

- "Which software tenders close in the next two weeks?"
- "Show open IT tenders in Scotland worth more than £100,000."
- "Which open tenders are suitable for a small business?"

## Tools

| Tool | What it does |
| --- | --- |
| `search_tenders` | Search by words, region, category, value, closing date and small-business suitability. |
| `get_tender` | Full record for one tender, with a link to the official notice. |
| `tender_overview` | Counts by region and category, and how many close within 7 and 30 days. |

## Install

You need Node.js 18 or newer.

**Claude Code**

```
claude mcp add uk-tenders -- npx -y github:SoftCodeXLTD/uk-tenders-mcp
```

**Claude Desktop, Cursor and others.** Add this to your MCP settings file:

```json
{
  "mcpServers": {
    "uk-tenders": {
      "command": "npx",
      "args": ["-y", "github:SoftCodeXLTD/uk-tenders-mcp"]
    }
  }
}
```

## Where the data comes from

The tenders come from the official [Contracts Finder](https://www.contractsfinder.service.gov.uk) and [Find a Tender](https://www.find-tender.service.gov.uk) services. SoftCodeX collects them, keeps software and IT notices, removes withdrawn and replaced ones, and publishes the result at <https://softcodex.co.uk/tenders/uk-tenders.json>. The server reads that file, so it never calls the government services itself and never hits their rate limits.

The same list is available to people at <https://softcodex.co.uk/tenders/>, where you can search, filter and export it to CSV.

Use `TENDERS_DATA_URL` to point the server at a different copy of the data.

## Limits

- Only software, IT and digital tenders are included, not all public tenders.
- The list is refreshed several times a day. A tender can close or be withdrawn between refreshes. Always check the official notice before you bid.
- The stated value is what the buyer published. Many notices give no value, or give the value of a whole framework.

## Licence

The code is MIT licensed. Tender data contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Built by [SoftCodeX](https://softcodex.co.uk), a UK software company.
