---
title: How do I update the site?
permalink: /en/guide/
lead: A short guide for whoever manages the platform. All edits are made directly on the GitHub website, and no software is needed.
body_class: ""
---
<div class="prose" markdown="1">

<div class="callout" markdown="1">
**The general rule.** At the top of every page there is an “Edit this page” link that opens the right file directly in GitHub. Click the pencil icon (Edit), make your change, then click **Commit changes**. The site is rebuilt and encrypted again automatically within about three minutes, and an empty “Private platform” page may appear in the meantime. Edits are always made on the repository's default branch, which is the branch these links open.
</div>

## Frequent updates

| What do I want to do? | File | What do I change? |
|---|---|---|
| Update the timeline | `_data/timeline.yml` | Change the milestone's `status` to `done`, `current`, `upcoming` or `late`, or add a new milestone in the same format. |
| Update the status of a task | `_data/tasks.yml` | Change `status` to `todo`, `doing`, `done` or `blocked`. You can edit `due` and `note`. |
| Assign a task to a member | `_data/tasks.yml` | Under the task, add a line such as `owners: [maysaa, abbas]` or `owners: [all]`. The ids: `maysaa`, `mounir`, `soundous`, `abbas` and `ali`. The names appear automatically on the tasks page and the participants page. |
| Add a task | `_data/tasks.yml` | Copy an existing task inside the appropriate phase and edit its fields. |
| Change the status of the brief | `brief.html` | The `status` line at the top of the file: `draft` (Draft), `review` (Under review), `final` (Final version), `submitted` (Submitted) or `published` (Published). Also update `version` and `updated`. |
| Edit the text of the brief | The “Policy brief” page itself | The text is stored encrypted and is not edited directly from GitHub. See “Editing the text of the brief” below. |
| Edit the proposal | `proposal.html` | Each section is inside a `<div class="field">`. |
| Edit the interview guide | `interviews.html` | Each question is inside an `<li>`. A core question starts with `<span class="lvl">أساسي</span>` in the Arabic file, and with `<span class="lvl">Core</span>` in the English file `en/interviews.html`. If you add a question, adjust the `start` number in the lists that follow it. |
| Edit a participant's details or role | `_data/participants.yml` | The name, the role and the short bio, and you can add a `focus` list with the participant's areas of work. Do not add an email address or a phone number. |

## Adding meeting minutes

1. Open the `_meetings` folder and click **Add file**, then **Create new file**.
2. Name the file with the date of the meeting followed by a short word in Latin letters, such as `2026-12-21-review.md`.
3. Copy the content of the file `_meetings/_template.md` and paste it, then edit the front matter:
   - `title` is the title of the meeting, and `date` is its date.
   - `status`: write `held` once it has taken place (or `scheduled` if its date has been set, or `planned` if it is proposed, or `cancelled`).
   - `kind: interview` if the session is an interview with an expert and not a team meeting.
   - `participants`: the ids of those who attended, from among `ali`, `maysaa`, `mounir`, `soundous` and `abbas`.
   - `absent`: the ids of those who sent apologies.
   - `summary`: a single line that appears in the list of meetings.
4. Write the agenda, the decisions and the resulting tasks below the front matter, then **Commit changes**.

After every meeting, transfer the resulting tasks to `_data/tasks.yml` so that they appear on the tasks page and on the home page. After the kickoff meeting, add `owners` to every task that was assigned.

## Two languages: Arabic and English

The platform has two languages: Arabic at the usual addresses, and English under `/en/`. The language button at the top of every page takes you to the same page in the other language. **The translation does not update itself:** every change to an Arabic text needs the matching change in English.

| What you edit in Arabic | Where is its English counterpart? |
|---|---|
| A task, a milestone or a participant (`_data/tasks.yml`, `_data/timeline.yml` and `_data/participants.yml`) | In the same file: the field ending in `_en` under the Arabic field (`title_en`, `note_en`, `desc_en` and `role_en`). The status, the date and the owner are written once for both languages. |
| Meeting minutes in `_meetings` | A file with the same name in `_meetings_en`. |
| The proposal, the interview guide and the other pages | The file with the same name inside the `en` folder. The status, version and update date are taken from the Arabic page, so they are not written there. |
| The text of the brief | The English brief page: “Edit text”, then upload the file `brief_enc_en.json` to `_data`. |
| The evidence page | The template `evidence_content_en.html`, the source register `_data/sources_en.yml`, the incident texts `_data/wp_incidents_en.yml`, and the pre-war reports `_data/team_prewar_fires_en.yml`. The English chart titles and village names are in `scripts/stats_i18n.py`. |
| Menu titles and button texts | `_data/nav.yml` (the `title_en` field) and `_data/ui.yml`. |

- If the English field of a task or a milestone is forgotten, the Arabic text appears in its place on the English page, and the page does not break.
- When the figures are recomputed, `build_stats.py` stops if it finds an Arabic text with no translation (a new chart title or a new incident) and prints it: add its translation, then run it again.
- The brief and the “Evidence and data” and “Platform” pages open in both languages with the same platform password.
- The two Word files (the proposal and the interview guide) are in Arabic only.

## The evidence page

The “Evidence and data” page shows the data as charts, and the “Platform” page shows the map, the filters and the charts that follow them. The content of both pages and all their working files (the templates `evidence_content.html` and `platform_content.html` and their English versions, the source register, the incident register, the raw data, the calculation scripts) are stored encrypted in the repository, and they are not edited directly on the GitHub website. Both pages open automatically for anyone who entered the platform password.

It is edited on a computer, and this requires Node.js and Jekyll (and Python 3 if the figures are recalculated). From the root of the repository after downloading it:

```bash
node scripts/evidence.mjs unpack   # asks for the platform password and unpacks the working files into their places
# ... edit the files (see the table below) ...
node scripts/evidence.mjs pack     # builds the two pages and writes the two encrypted files again (no password needed)
node scripts/evidence.mjs clean    # deletes the readable working files from the folder
```

After `pack`, upload the two files `assets/secure/evidence.bin` and `_private/evidence-src.bin` to the repository. The readable working files are not uploaded: git ignores them.

| What do I want to do? | Working file | Notes |
|---|---|---|
| Add or edit a source | `_data/sources.yml` | Each source has an `id`, a `type` and a `verify` value. Write `verify: read` only if a member of the team has read the original source. |
| Add a white phosphorus incident | `_data/wp_incidents.yml` | The town must exist in `_data/localities.yml` (add it with its coordinates if it does not). After the addition, the calculation is run again. |
| Give a town its Arabic name in the fire tables | `_data/place_ar.yml` | Add a line that links the name as it appears in the EFFIS data to the Arabic name. |
| Edit the explanatory texts | `evidence_content.html` (and the English `evidence_content_en.html`) | The figures on the page are read automatically from `_data/fire_stats.json`, so they are not typed by hand. |
| Add a pre-war fire report from the team monitoring | `_data/team_prewar_fires.yml` | Every report is checked against the satellite data when the calculation is run again. |
| Add a chart to the page | `scripts/build_stats.py`, then `evidence_content.html` | The chart is defined in the `charts` section of the script, then inserted with a line `{% raw %}{% include viz.html key="chart_name" type="columns" %}{% endraw %}` in both templates. The English title and labels of the chart are added to `scripts/stats_i18n.py`. The types: `columns` for columns, `bars` for horizontal bars, `lines` for lines. Each chart has a button to show the table and a button to download it as an image. |
| Edit the interactive explorer | `assets/js/map.js` | The filters, the map and the charts linked to them. Its data is in `assets/data/map.json`, which is written by `build_stats.py`. |

Recalculating the fire data (after `unpack` and before `pack`):

```bash
pip install shapely pyproj numpy pyyaml
python3 scripts/fetch_data.py --effis   # updates the EFFIS burnt areas for the current year
python3 scripts/build_stats.py          # recalculates the figures and the map data
```

- There are only two fire sources: NASA FIRMS for active fire points, and EFFIS for burnt areas.
- Without options, `scripts/fetch_data.py` also downloads the annual NASA FIRMS archive. The file for the current year is not published in the open archive before the year ends, so its points are downloaded directly from the NASA FIRMS API (see the next paragraph), not from GWIS or from any other intermediary.
- Points for the current year: `scripts/fetch_firms_api.py` downloads them from the NASA FIRMS API in batches of 5 days, with a free key (MAP_KEY) that is requested from the page `firms.modaps.eosdis.nasa.gov/api/area`. The key is stored as a secret in the repository under the name `FIRMS_MAP_KEY` (Settings, then Secrets and variables, then Actions), then the “Fetch NASA FIRMS points” workflow is run from the Actions tab. The files are saved in the `firms-data` branch, and from there they are moved to `data/raw/firms/` before running `build_stats.py`. To run it on a computer instead: `FIRMS_MAP_KEY=... python3 scripts/fetch_firms_api.py --start 2026-01-01`. The key is not written in any file and is not sent in chats. The 2026 points were downloaded on 19 December 2026 and included in the calculation: `build_stats.py` automatically reads the `firms-api_*` files for every year that has no archive file, and the download is repeated when the final version of the data for the last months is released.
- The boundary of the Yellow Line zone is in `data/geo/idf_security_zone_2026_06_18.geojson`, and the method used to extract it is in `scripts/georef/`. If a more accurate boundary becomes available, replace the file and run `build_stats.py` again.
- The lands of the villages around the line are in `data/geo/villages_near_line.geojson`. They are built with two scripts in `scripts/georef/`: the first, `fetch_villages_overture.py`, downloads the village boundaries (it requires `pip install pyarrow`), and the second, `build_villages.py`, classifies the villages by their position relative to the line. If the boundary of the zone changes, run the second one again before `build_stats.py`.

## The password

The platform has one password, shared among the members of the team. It opens all the pages, including the text of the brief and the “Evidence and data” and “Platform” pages. It is entered once on each device if the “Remember me on this device” option stays enabled. To sign out of a shared device, click “Lock the platform on this device” at the bottom of any page.

How does the protection work? With every edit, GitHub Actions builds the site, then encrypts every page and every data file before publishing, and the decryption happens in the browser of whoever knows the password. The text of the brief and the content of the evidence and platform pages are stored in the repository encrypted with the platform key, because the repository is public: neither the password nor this content exists in any readable file inside it.

### Editing the text of the brief

1. Open the “Policy brief” page.
2. Click “Edit text”, and edit the text (in Markdown format) while following the preview.
3. Click “Download encrypted file”, and a file named `brief_enc_en.json` is downloaded (from the Arabic page: `brief_enc.json`).
4. Click “Open upload page”, and upload the file to the `_data` folder in place of the old file, then **Commit changes**.

The formatting rules that the English page recognizes: what follows the heading `## Executive summary` is placed in a frame, the numbered list after `## Recommendations` is displayed as recommendations, the list after `## References` is displayed as references, and a table preceded by a line that starts with “Table” and followed by a line that starts with “Source” is displayed with its title and its source. The Arabic page applies the same rules to the Arabic headings `## الملخص التنفيذي:`, `## التوصيات:` and `## المراجع:`.

Charts inside the brief: each chart sits where a separate line of the form `[[chart:key|title|source]]` is. The line can be moved or deleted, and its title and source can be edited. The charts themselves are stored with the text in the encrypted file, and they are updated on a computer with the command `node scripts/seal.mjs brief text.md --en --stats` (it takes the charts from the figures file after `evidence.mjs unpack`).

### Changing the platform password (on a computer)

This step requires Node.js and is run from the root of the repository after downloading it:

```bash
node scripts/protect-keys.mjs platform
```

The script asks for the current password and then the new one, writes the two files `_protect/platform.json` and `_data/platform_pub.json`, and encrypts the text of the brief and the evidence and platform pages again with the new key. Upload all the changed files together to the repository, and after publishing, the new password is requested from everyone. Do not write the password in any file.

## The Word file

- **The proposal and the interview guide:** each of them is downloaded from the “Download Word (Arabic)” button on its page. To update the two files after editing the text:

  ```bash
  pip install python-docx beautifulsoup4 pyyaml
  python3 scripts/make_docx.py
  ```

- **The brief:** it is downloaded from its page after unlocking it (the “Download Word” or “Print / PDF” button). The file is generated in the browser from the current text.

## Shared files

Every file that the team shares is placed in [the team folder on Google Drive]({{ site.shared_drive }}): the recordings and transcripts of the two interviews, the references, and the versions of the proposal and the guide that were sent. The folder opens only for the team members added to it, and its link is on the home page and at the bottom of every page.

## Privacy

- The pages of the site are encrypted and do not open without the password, and search engines do not index them.
- **The repository on GitHub is public.** Whoever opens it can read the files of the tasks, the minutes and the proposal in their raw form, even without the password. The text of the brief and the evidence page with all its data are stored encrypted inside the repository. To close this door, the owner of the repository makes it private from `Settings` (publishing from a private repository requires a paid GitHub subscription).
- Do not put in the repository email addresses, phone numbers, recordings of the interviews, the names of sources who asked not to be named, or any password.

## Running the site on a computer (optional)

```bash
bundle install
bundle exec jekyll serve --config _config.yml,_config.build.yml
```

Then open the address that appears in the terminal. This is a local, unencrypted version. To try the encrypted version as it is published:

```bash
bundle exec jekyll build --config _config.yml,_config.build.yml
node scripts/protect.mjs _site
```

Building without the file `_config.build.yml` produces only an empty page. This is intentional: if the branch were published directly without GitHub Actions, no content would appear.

</div>
