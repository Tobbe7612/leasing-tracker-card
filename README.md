# Leasing Mileage Card

A responsive, brand-independent Home Assistant Lovelace card for tracking mileage against a vehicle leasing contract. Use any vehicle make and model, set your own vehicle name and brand, and optionally provide your own vehicle image and brand logo. Both image options can be omitted. Audi is only the vehicle used in the included demonstration screenshot and example configuration.

[![Open in HACS / Home Assistant Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Tobbe7612&repository=leasing-tracker-card&category=plugin)
[![Validate](https://github.com/Tobbe7612/leasing-tracker-card/actions/workflows/validate.yaml/badge.svg)](https://github.com/Tobbe7612/leasing-tracker-card/actions/workflows/validate.yaml)
[![Latest release](https://img.shields.io/github/v/release/Tobbe7612/leasing-tracker-card)](https://github.com/Tobbe7612/leasing-tracker-card/releases)
[![License](https://img.shields.io/github/license/Tobbe7612/leasing-tracker-card)](LICENSE)

## Features

- Works with any Home Assistant entity whose state is a numeric odometer value in kilometres.
- Shows total and contract-year mileage, allowance usage, remaining mileage, and projections.
- Uses contract anniversaries to define the three annual periods.
- Displays distances in kilometres or Swedish miles (`mil`); all inputs and calculations use kilometres (`1 mil = 10 km`).
- Supports custom vehicle name, brand, optional vehicle image, and optional logo.
- Responsive layout for wide and narrow dashboards.
- No custom integration, helpers, automations, external JavaScript libraries, or build step.

## Screenshots

### Desktop

![Leasing Mileage Card running in Home Assistant on desktop](Audi%20Leasing%20Tracker_%20K%C3%B6rstr%C3%A4cka%20och%20prognos.png)

This is a demonstration using an Audi Q4. A genuine mobile screenshot is not currently included; add one when available. The screenshot is illustrative and does not imply affiliation with Audi.

## Installation

### HACS

Until the repository is included in the default catalog, add `Tobbe7612/leasing-tracker-card` as a custom repository of type **Dashboard** in HACS, then download it. HACS installs the card JavaScript under `/config/www/community/leasing-tracker-card/` and registers the dashboard resource. Use the resource URL HACS provides, commonly `/hacsfiles/leasing-tracker-card/leasing-mileage-card.js`.

### Home Assistant Marketplace

Home Assistant 2026.11 and later includes Marketplace. While `Tobbe7612/leasing-tracker-card` is not in the default catalog, open it with the Marketplace link above or add it from that repository URL. Install the dashboard card and use the resource URL shown by the install flow. If dashboard resources are YAML-managed, add that resource there yourself. Marketplace installs the card JavaScript; it does not place the demonstration vehicle image at the custom `/local/leasing-mileage/` path used by the example.

HACS and Marketplace use the same `hacs.json` metadata. Catalog inclusion is a separate step: the repository needs its checks and release in place, then must be submitted to the HACS default catalog.

### Manual installation

1. Copy `leasing-mileage-card.js` to `/config/www/leasing-mileage-card.js`.
2. In **Settings → Dashboards → Resources**, add `/local/leasing-mileage-card.js` as a **JavaScript module**.
3. If using the demonstration vehicle image, copy `www/leasing-mileage/vehicles/audi-q4.webp` to `/config/www/leasing-mileage/vehicles/audi-q4.webp`.
4. Add the example configuration below as a manual card and change it for your vehicle and contract.
5. Reload the dashboard.

The image under the repository's `www/` folder is not automatically exposed by Home Assistant at `/local/`. Copy it to Home Assistant's `/config/www/` folder yourself. You can instead omit the image or supply your own.

## Configuration

```yaml
type: custom:leasing-mileage-card
entity: sensor.hem_audi_q4_mileage

vehicle_name: "Audi Q4 e-tron Sportback"
vehicle_brand: "Audi"
vehicle_image: "/local/leasing-mileage/vehicles/audi-q4.webp"
# Optional: remove this line to show the brand as text and use no logo.
# vehicle_logo: "/local/leasing-mileage/logos/my-brand.png"

contract_start: "2026-11-12"
contract_end: "2029-11-11"

start_km: 0
year_2_start_km: null
year_3_start_km: null
contract_end_km: null

annual_limit_km: 25000
total_limit_km: 75000
distance_unit: "mil"
```

The dates and odometer values above are the current example values. Replace the entity and contract data with your own. Values shown as `null` are intentionally unset until the corresponding anniversary or contract end has occurred.

## Configuration reference

Only `entity` is required for the card element to load, but valid dates, starting mileage, and positive allowance values are required for valid calculations. Defaults below are the implementation defaults when a field is omitted.

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `entity` | Yes | — | Entity ID of the odometer sensor. Its state must be a non-negative numeric kilometre value, or `unknown`/`unavailable`. |
| `vehicle_name` | No | `Vehicle` | Vehicle/model title. |
| `vehicle_brand` | No | empty | Brand text. Shown when no logo is configured or its image fails to load. |
| `vehicle_image` | No | empty | URL/path for the vehicle image. Omit for a title placeholder. |
| `vehicle_logo` | No | empty | URL/path for a brand logo. Independent of the vehicle image; omit to use brand text without a logo. |
| `contract_start` | Yes for valid calculations | empty | Contract start date in `YYYY-MM-DD` form. |
| `contract_end` | Yes for valid calculations | empty | Inclusive final contract date in `YYYY-MM-DD` form. Must not precede the start date. |
| `start_km` | Yes for valid calculations | `null` | Odometer value at contract start/delivery, in kilometres. Must be non-negative. |
| `year_2_start_km` | No until year 2 begins | `null` | Odometer at the start of contract year 2, in kilometres. Supply it when needed to calculate that historical year. |
| `year_3_start_km` | No until year 3 begins | `null` | Odometer at the start of contract year 3, in kilometres. Requires `year_2_start_km`. |
| `contract_end_km` | No until the contract ends | `null` | Odometer at contract end, in kilometres. Set it after the contract closes to freeze final mileage and avoid counting later driving. |
| `annual_limit_km` | Yes for valid calculations | `null` | Allowance per contract year, in kilometres; must be greater than zero. |
| `total_limit_km` | Yes for valid calculations | `null` | Allowance for the full contract, in kilometres; must be greater than zero. |
| `distance_unit` | No | `mil` | Display unit: `km` or Swedish `mil`. Input values and calculations always use kilometres. |

The card uses the configured dates to divide the contract into anniversary years. Set year 2 and year 3 starting odometer readings when those years begin. Missing historical baselines are shown as missing, not treated as zero.

## Vehicle image and brand logo

Users provide their own assets. This project does not bundle an Audi logo or require any logo. The included vehicle image is a demonstration image; you can replace it with an image you have permission to use.

Home Assistant serves files placed under `/config/www/` at `/local/`. For example, copy a vehicle image to `/config/www/leasing-mileage/vehicles/my-car.webp` and set:

```yaml
vehicle_name: "My vehicle"
vehicle_brand: "My brand"
vehicle_image: "/local/leasing-mileage/vehicles/my-car.webp"
```

To provide your own logo, copy it to `/config/www/leasing-mileage/logos/my-brand.png` and add:

```yaml
vehicle_logo: "/local/leasing-mileage/logos/my-brand.png"
```

Omit `vehicle_logo` or set it to `null`/an empty string for no logo. The brand is shown as text in that case. The vehicle image is independently optional; without it, the card displays a title placeholder. If either image fails to load, the card falls back to brand text or the vehicle placeholder respectively.

### Image behavior and recommendations

The card uses standard browser `<img>` elements and does not check extensions or impose source dimensions. A format works when the user's browser can decode it and Home Assistant serves it with a suitable MIME type. JPEG, PNG, and WebP are practical raster formats; static SVG can be used for a logo in browsers that support it. These are practical recommendations, not an enforced allowlist.

The vehicle image fills a responsive header box with `object-fit: cover`, `object-position: 70% 55%`, and a fade at the left edge. The browser may crop the image to fill the box. A wide landscape image with the vehicle fully visible and its focal point around 70% across usually fits best. Transparent backgrounds are optional; they can blend well with the dark card, as can a dark background.

The logo uses `object-fit: contain`, preserves its aspect ratio, and is not cropped. Its maximum display box is 100 × 62 CSS pixels on desktop and 58 × 40 pixels on narrow layouts. Transparency is recommended for a clean fit on the dark panel but is not required. No source dimensions or file extensions are enforced.

## Mileage calculations and forecasts

- Odometer readings, annual limits, and total limits are configured in kilometres.
- `distance_unit: km` displays kilometres. `distance_unit: mil` displays Swedish miles, where `1 mil = 10 km`.
- Annual periods follow contract anniversaries, with the contract end date included.
- The annual forecast projects the current contract year's average mileage rate across that full year. The total forecast projects the average rate since the contract start across the full contract.
- Forecasts are withheld until seven full days have elapsed since the applicable period started. The time of day is included in this threshold.
- The monthly average uses 365.2425 days divided by 12.
- Historical year totals need the odometer reading at the following anniversary. After contract end, `contract_end_km` freezes the final period and total.
- If a historical boundary value is missing, the card reports it rather than assuming zero. An unavailable sensor is reported unless a completed contract has a configured frozen end reading.

## Troubleshooting

- **Invalid configuration:** Check that dates use `YYYY-MM-DD`, `start_km` is non-negative, and both allowance values are positive numbers.
- **Missing historical mileage:** Set the applicable `year_2_start_km` or `year_3_start_km` anniversary reading. Year 3 requires the year 2 reading.
- **No forecast yet:** Wait until seven full days have elapsed in the relevant period.
- **Image not visible:** Confirm the file is under Home Assistant `/config/www/`, the YAML uses its `/local/` URL, and the browser supports the format. HACS/Marketplace do not copy this example image to the custom path.
- **Card not found:** Confirm the JavaScript module resource is registered and reload the dashboard after installation.

## Development and validation

No build step or runtime dependencies are used. With Node.js 18 or later, run:

```sh
npm test
node --check leasing-mileage-card.js
```

The GitHub workflow runs those checks and the HACS action with the `plugin` category.

## License and demonstration disclaimer

The original card code and documentation are offered under the MIT License; see [LICENSE](LICENSE). The included demonstration vehicle image is separate from the MIT-licensed code and documentation; its redistribution rights are not specified here. Confirm you have permission to publish it or replace it with an image you can redistribute.

The Audi branding and vehicle shown in the demonstration screenshots are for illustrative purposes only. This project is independent and is not affiliated with, endorsed by, or sponsored by Audi AG. Users can replace the vehicle image and logo with their own assets.

## First public release checklist

- Create the public GitHub repository `Tobbe7612/leasing-tracker-card` and upload this project.
- Enable Issues, and add a repository description and relevant topics such as `home-assistant`, `lovelace`, `dashboard`, and `hacs`.
- Confirm rights to redistribute the included demonstration vehicle image, or replace it with an asset you can publish.
- Add a genuine mobile screenshot when one is available.
- Confirm GitHub Actions passes, then publish a full GitHub release tagged `v1.0.0`.
- For default HACS/Marketplace catalog inclusion, submit the repository to `hacs/default` after the checks and release are ready. Until then, users can add it by repository link.
