/*
 * Leasing Mileage Card — standalone Home Assistant Lovelace card.
 * No build step, custom integration, helper entity, or third-party runtime.
 * Load this file as a Lovelace JavaScript module resource.
 */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const DEFAULTS = {
    vehicle_name: 'Vehicle',
    vehicle_brand: '',
    vehicle_logo: '',
    vehicle_image: '',
    contract_start: '',
    contract_end: '',
    start_km: null,
    year_2_start_km: null,
    year_3_start_km: null,
    contract_end_km: null,
    annual_limit_km: null,
    total_limit_km: null,
    distance_unit: 'mil',
  };

  function dateOnly(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
      ? date
      : null;
  }

  function utcDay(date) {
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
  }

  function daysBetween(from, to) {
    return utcDay(to) - utcDay(from);
  }

  function addYearsClamped(date, years) {
    const year = date.getFullYear() + years;
    const month = date.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(date.getDate(), lastDay));
  }

  function numberOrNull(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!text || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }

  function calculateMileage(config, entity, today = new Date()) {
    const cfg = { ...DEFAULTS, ...config };
    const errors = [];
    const start = dateOnly(cfg.contract_start);
    const contractLastDay = dateOnly(cfg.contract_end);
    const startKm = numberOrNull(cfg.start_km);
    const year2Km = numberOrNull(cfg.year_2_start_km);
    const year3Km = numberOrNull(cfg.year_3_start_km);
    const contractEndKm = numberOrNull(cfg.contract_end_km);
    const annualLimit = numberOrNull(cfg.annual_limit_km);
    const totalLimit = numberOrNull(cfg.total_limit_km);
    const unit = cfg.distance_unit === 'km' ? 'km' : cfg.distance_unit === 'mil' ? 'mil' : null;
    const rawState = entity?.state;
    const currentKm = rawState === 'unknown' || rawState === 'unavailable' ? null : numberOrNull(rawState);

    if (!cfg.entity || typeof cfg.entity !== 'string') errors.push('An odometer entity is required.');
    if (!start || !contractLastDay || contractLastDay < start) errors.push('Contract dates must be valid; end must not precede start.');
    if (startKm === null || startKm < 0) errors.push('start_km must be a non-negative number.');
    if (annualLimit === null || annualLimit <= 0) errors.push('annual_limit_km must be greater than zero.');
    if (totalLimit === null || totalLimit <= 0) errors.push('total_limit_km must be greater than zero.');
    if (!unit) errors.push('distance_unit must be "km" or "mil".');
    if (year2Km !== null && year2Km < 0) errors.push('year_2_start_km cannot be negative.');
    if (year3Km !== null && year3Km < 0) errors.push('year_3_start_km cannot be negative.');
    if (year2Km !== null && startKm !== null && year2Km < startKm) errors.push('year_2_start_km is below start_km.');
    if (year3Km !== null && year2Km !== null && year3Km < year2Km) errors.push('year_3_start_km is below year_2_start_km.');
    if (year3Km !== null && year2Km === null) errors.push('year_3_start_km requires year_2_start_km.');
    if (contractEndKm !== null && contractEndKm < 0) errors.push('contract_end_km cannot be negative.');
    if (contractEndKm !== null && startKm !== null && contractEndKm < startKm) errors.push('contract_end_km is below start_km.');
    if (contractEndKm !== null && year3Km !== null && contractEndKm < year3Km) errors.push('contract_end_km is below year_3_start_km.');
    if (currentKm !== null && currentKm < 0) errors.push('The odometer value cannot be negative.');
    if (currentKm !== null && startKm !== null && currentKm < startKm) errors.push('The odometer value is below start_km.');
    if (rawState !== undefined && rawState !== null && !['unknown', 'unavailable'].includes(rawState) && currentKm === null) errors.push('The odometer state is not numeric.');

    const empty = {
      valid: false, errors, currentKm, totalKm: null, remainingTotalKm: null,
      usedPercent: null, totalForecastKm: null, deviationKm: null,
      averagePerDayKm: null, averagePerMonthKm: null, status: 'invalid',
      statusTitle: 'Kontrollera konfigurationen', statusText: errors.join(' '),
      activeIndex: -1, years: [], unit: unit || 'mil', annualLimitKm: annualLimit,
      totalLimitKm: totalLimit,
    };
    const endExclusive = start && contractLastDay
      ? new Date(contractLastDay.getFullYear(), contractLastDay.getMonth(), contractLastDay.getDate() + 1)
      : null;
    const canUseFrozenEnd = endExclusive && today >= endExclusive && contractEndKm !== null;
    if (errors.length || (currentKm === null && !canUseFrozenEnd)) {
      if (!errors.length) {
        empty.status = 'unavailable';
        empty.statusTitle = 'Mätare saknas';
        empty.statusText = 'Odometersensorn är okänd eller otillgänglig.';
      }
      return empty;
    }

    const starts = [start, addYearsClamped(start, 1), addYearsClamped(start, 2)];
    const ends = [starts[1], starts[2], endExclusive];
    const thirdAnniversary = addYearsClamped(start, 3);
    const expectedEnd = new Date(thirdAnniversary.getFullYear(), thirdAnniversary.getMonth(), thirdAnniversary.getDate() - 1);
    if (starts[1] > contractLastDay || starts[2] > endExclusive || daysBetween(expectedEnd, contractLastDay) !== 0) {
      return { ...empty, errors: ['Contract dates must describe three full anniversary years.'] };
    }
    const baselines = [startKm, year2Km, year3Km];
    const endValueMissing = today >= endExclusive && contractEndKm === null;
    const finalOdometer = today >= endExclusive ? contractEndKm : currentKm;
    const activeIndex = today < start ? -1 : today >= endExclusive ? 3 : starts.findLastIndex((d) => today >= d);
    const totalKm = finalOdometer === null ? null : finalOdometer - startKm;
    const totalDays = daysBetween(start, endExclusive);
    const totalDurationMs = endExclusive.getTime() - start.getTime();
    const elapsedTotalMs = Math.max(0, Math.min(totalDurationMs, today.getTime() - start.getTime()));
    const elapsedTotalDays = elapsedTotalMs / DAY;
    const totalForecastKm = totalKm !== null && elapsedTotalMs >= 7 * DAY
      ? (today >= endExclusive ? totalKm : totalKm * totalDurationMs / elapsedTotalMs)
      : null;
    const remainingTotalKm = totalKm === null ? null : totalLimit - totalKm;
    const deviationKm = totalForecastKm === null ? null : totalForecastKm - totalLimit;
    const averagePerDayKm = totalKm !== null && elapsedTotalDays > 0 ? totalKm / elapsedTotalDays : null;
    const averagePerMonthKm = averagePerDayKm === null ? null : averagePerDayKm * (365.2425 / 12);
    const years = starts.map((yearStart, index) => {
      const yearEnd = ends[index];
      const started = today >= yearStart;
      const completed = today >= yearEnd;
      const current = index === activeIndex;
      const requiredStartKm = baselines[index];
      const requiredEndKm = index < 2 ? baselines[index + 1] : finalOdometer;
      let actualKm = null;
      let missingBaseline = false;
      let invalidOdometer = false;
      let forecastKm = null;
      let remainingKm = null;
      let percent = null;
      let forecastPercent = null;

      if (started) {
        if (requiredStartKm === null || (completed && index < 2 && requiredEndKm === null) || (completed && index === 2 && contractEndKm === null)) {
          missingBaseline = true;
        } else {
          const endKm = completed || index === 2 ? requiredEndKm : currentKm;
          if (endKm === null || endKm < requiredStartKm) {
            invalidOdometer = true;
          } else {
            actualKm = endKm - requiredStartKm;
            remainingKm = annualLimit - actualKm;
            percent = actualKm / annualLimit * 100;
            const durationMs = yearEnd.getTime() - yearStart.getTime();
            const elapsedMs = Math.max(0, Math.min(durationMs, today.getTime() - yearStart.getTime()));
            forecastKm = completed ? actualKm : elapsedMs >= 7 * DAY ? actualKm * durationMs / elapsedMs : null;
            forecastPercent = forecastKm === null ? null : forecastKm / annualLimit * 100;
          }
        }
      }
      let status = !started ? 'not-started' : completed ? 'completed' : 'ongoing';
      let statusText = !started ? 'Ej påbörjad' : completed ? 'Slutfört' : 'Pågår';
      if (missingBaseline) {
        status = 'missing';
        statusText = completed && index === 2 && contractEndKm === null ? 'Slutvärde saknas' : 'Startvärde saknas';
      }
      if (invalidOdometer) { status = 'invalid'; statusText = 'Ogiltigt mätarvärde'; }
      if (actualKm !== null && actualKm > annualLimit) {
        status = completed ? 'exceeded' : 'risk';
        statusText = 'Årsgränsen överskriden';
      } else if (forecastPercent !== null && forecastPercent > 100) status = completed ? 'exceeded' : 'risk';
      else if (forecastPercent !== null && forecastPercent >= 85 && !completed) status = 'warning';
      return {
        index, start: yearStart, endInclusive: new Date(yearEnd.getFullYear(), yearEnd.getMonth(), yearEnd.getDate() - 1),
        active: current, started, completed, actualKm, remainingKm, percent, forecastKm,
        forecastPercent, status, statusText, missingBaseline, invalidOdometer,
      };
    });

    let status = 'ok';
    let statusTitle = 'Inom plan';
    let statusText = endValueMissing
      ? 'Ange kontraktets slutmätarställning för att låsa periodens slutresultat.'
      : today < start
      ? `Avtalet börjar ${formatDate(start)}.`
      : deviationKm === null
      ? 'Prognosen visas när minst sju avtalsdagar har passerat.'
      : `Prognosen ligger ${formatDistance(Math.abs(deviationKm), unit, 0)} ${deviationKm > 0 ? 'över' : 'under'} avtalsgränsen.`;
    if (endValueMissing) { status = 'missing'; statusTitle = 'Slutvärde saknas'; }
    else if (today < start) { status = 'not-started'; statusTitle = 'Ej påbörjad'; }
    else if (remainingTotalKm !== null && remainingTotalKm < 0) {
      status = 'risk';
      statusTitle = 'Gränsen överskriden';
      statusText = 'Den aktuella mätarställningen har redan passerat avtalets totalgräns.';
    }
    else if (deviationKm === null) { status = 'pending'; statusTitle = 'För lite data'; }
    else if (deviationKm !== null && deviationKm > 0) { status = 'risk'; statusTitle = 'Risk'; }
    else if (deviationKm !== null && deviationKm >= -totalLimit * 0.1) { status = 'warning'; statusTitle = 'Varning'; }

    return {
      valid: true, errors: [], currentKm, totalKm, remainingTotalKm,
      usedPercent: totalKm === null ? null : totalKm / totalLimit * 100, totalForecastKm, deviationKm,
      averagePerDayKm, averagePerMonthKm, status, statusTitle, statusText,
      activeIndex, years, unit, annualLimitKm: annualLimit, totalLimitKm: totalLimit,
    };
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function formatNumber(value, decimals = 0) {
    return new Intl.NumberFormat('sv-SE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  }

  function formatDistance(km, unit, decimals = 0) {
    if (km === null || km === undefined || !Number.isFinite(km)) return '—';
    return unit === 'mil' ? `${formatNumber(km / 10, decimals)} mil` : `${formatNumber(km, decimals)} km`;
  }

  function formatDate(date) {
    return new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }).format(date).replace('.', '');
  }

  function progressColor(status) {
    if (['risk', 'exceeded', 'invalid'].includes(status)) return '#ff4e61';
    if (status === 'warning') return '#ffc247';
    if (['missing', 'pending', 'not-started'].includes(status)) return '#a9bdcf';
    return '#42e66b';
  }

  function renderYear(year, model, config) {
    const allowance = model.annualLimitKm;
    const bar = year.percent === null ? 0 : Math.min(100, Math.max(0, year.percent));
    const color = progressColor(year.status);
    const showMetrics = year.actualKm !== null;
    const forecast = year.forecastKm === null ? '—' : formatDistance(year.forecastKm, model.unit, 0);
    const used = showMetrics ? `${formatDistance(year.actualKm, model.unit, 0)} / ${formatDistance(allowance, model.unit, 0)}` : year.missingBaseline ? year.statusText : '—';
    const percent = year.percent === null ? '' : `${formatNumber(year.percent, 1)} %`;
    const remaining = year.remainingKm === null ? '—' : formatDistance(year.remainingKm, model.unit, 0);
    const statusClass = year.status === 'ongoing' ? 'ongoing' : year.status;
    return `<article class="year ${year.active ? 'active' : ''} ${statusClass}">
      <header class="year-head"><div><b>År ${year.index + 1}</b><span>${formatDate(year.start)} – ${formatDate(year.endInclusive)}</span></div><em>${escapeHtml(year.statusText)}</em></header>
      <div class="progress"><i style="width:${bar}%;background:${color}"></i></div>
      <div class="usage"><strong>${used}</strong><b>${percent}</b></div>
      ${year.missingBaseline ? `<p class="missing">${escapeHtml(year.statusText)}</p>` : year.invalidOdometer ? '<p class="missing">Kontrollera mätarvärdet och startbaslinjen.</p>' : ''}
      <div class="year-bottom"><div><small>Återstående</small><b>${year.missingBaseline || year.invalidOdometer ? '—' : remaining}</b></div><div><small>Årsprognos</small><b>${year.missingBaseline || year.invalidOdometer || !year.started ? '—' : forecast}</b></div></div>
    </article>`;
  }

  function renderCard(config, model) {
    const title = escapeHtml(config.vehicle_name || 'Vehicle');
    const brand = escapeHtml(config.vehicle_brand || '');
    const logo = escapeHtml(config.vehicle_logo || '');
    const image = escapeHtml(config.vehicle_image || '');
    const brandMarkup = logo
      ? `<img class="logo" src="${logo}" alt="${brand}"><span class="brand-fallback" ${brand ? 'hidden' : ''}>${brand}</span>`
      : `<span class="brand-fallback">${brand}</span>`;
    const maxPct = model.valid ? Math.min(100, Math.max(0, model.usedPercent)) : 0;
    const hue = model.status === 'risk' ? '#ff4e61' : model.status === 'warning' ? '#ffc247' : '#42e66b';
    const totalDistance = model.valid ? formatDistance(model.totalKm, model.unit, 0) : '—';
    const remainDistance = model.valid ? formatDistance(model.remainingTotalKm, model.unit, 0) : '—';
    const forecast = model.totalForecastKm === null ? '—' : formatDistance(model.totalForecastKm, model.unit, 0);
    const deviation = model.deviationKm === null ? '—' : `${model.deviationKm > 0 ? '+' : '−'}${formatDistance(Math.abs(model.deviationKm), model.unit, 0)} (${formatNumber(Math.abs(model.deviationKm / model.totalLimitKm * 100), 1)} %)`;
    const deviationClass = model.deviationKm === null ? '' : model.deviationKm > 0 ? 'negative' : model.status === 'warning' ? 'warning-text' : 'positive';
    const avgDay = model.averagePerDayKm === null ? '—' : formatDistance(model.averagePerDayKm, model.unit, 1);
    const avgMonth = model.averagePerMonthKm === null ? '—' : formatDistance(model.averagePerMonthKm, model.unit, 0);
    const lease = model.valid ? `${formatDate(dateOnly(config.contract_start))} – ${formatDate(dateOnly(config.contract_end))}` : 'Kontrollera avtalsdatum';
    const currentYear = model.activeIndex >= 0 && model.activeIndex < 3 ? `År ${model.activeIndex + 1} av 3` : model.activeIndex === -1 ? 'Avtalet har inte startat' : 'Avtalet har avslutats';
    const ringPercent = model.valid && model.usedPercent !== null ? `${formatNumber(model.usedPercent, 1)} %` : '—';
    const ringDegrees = maxPct * 3.6;
    const yearCards = model.years.map((year) => renderYear(year, model, config)).join('');
    const configError = model.errors.length ? `<div class="config-error">${model.errors.map(escapeHtml).join('<br>')}</div>` : '';
    const meterError = !model.errors.length && !model.valid ? `<div class="config-error">${escapeHtml(model.statusText)}</div>` : '';
    const imageMarkup = image
      ? `<img class="vehicle" src="${image}" alt="${title}"><div class="vehicle-placeholder" hidden><span>${title}</span></div>`
      : `<div class="vehicle-placeholder"><span>${title}</span></div>`;
    return `<style>
      :host{display:block;color:#f5f8fc;font-family:var(--primary-font-family,Arial,sans-serif)}*{box-sizing:border-box}.card{--line:#31485c;--muted:#b9c9d9;position:relative;overflow:hidden;padding:clamp(16px,2.2vw,32px);border:1px solid #334b61;border-radius:26px;background:radial-gradient(ellipse at 70% 8%,#14283b 0,#091623 54%,#050d16 100%);box-shadow:0 10px 28px #0006;container-type:inline-size}.top{display:grid;grid-template-columns:1fr minmax(30%,42%);gap:10px;align-items:start;min-height:110px}.identity{display:flex;align-items:center;gap:14px;min-width:0}.brandbox{display:flex;align-items:center;justify-content:center;min-width:86px;min-height:64px;padding-right:14px;border-right:2px solid #91a6b9}.logo{max-width:100px;max-height:62px;object-fit:contain}.brand-fallback{font-weight:750;font-size:clamp(16px,2vw,25px);color:#fff}.brand-fallback[hidden]{display:none}.heading h1{margin:0;font-size:clamp(20px,2.55vw,39px);line-height:1.12}.heading p{margin:4px 0 0;color:#9eafbf;font-size:clamp(12px,1.7vw,23px)}.heading p b{color:#ff334d;margin-right:12px}.vehicle-box{height:clamp(100px,17vw,235px);position:relative;overflow:hidden;mask-image:linear-gradient(90deg,transparent 0,#000 24%);}.vehicle{width:100%;height:100%;object-fit:cover;object-position:70% 55%;mix-blend-mode:screen}.vehicle-placeholder{height:100%;display:grid;place-items:center;background:linear-gradient(120deg,#102438,#0a1420);color:#8296aa;border-radius:18px}.overview{display:grid;grid-template-columns:minmax(210px,28%) minmax(260px,1fr) minmax(240px,34%);align-items:center;gap:clamp(14px,2vw,30px);margin:0 0 24px}.gauge-wrap{display:grid;place-items:center}.gauge{width:min(27cqw,390px);min-width:190px;aspect-ratio:1;border-radius:50%;padding:clamp(8px,1cqw,14px);background:conic-gradient(${hue} 0deg ${ringDegrees}deg,#263a4d ${ringDegrees}deg 360deg);}.gauge-inner{width:100%;height:100%;border-radius:50%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;background:radial-gradient(#0b1722,#050d15);padding:10px}.gauge-label{color:#d2dde8;font-size:clamp(13px,1.6cqw,23px)}.gauge-value{font-size:clamp(29px,3.8cqw,55px);font-weight:750;line-height:1.25;white-space:nowrap}.gauge-limit{font-size:clamp(13px,1.6cqw,23px);color:#d2dde8}.gauge hr{width:65%;border:0;border-top:1px solid #607387;margin:12px}.gauge-percent{font-size:clamp(19px,2.3cqw,34px);font-weight:700;color:${hue}}.facts{border-left:1px solid #536a7f;padding-left:clamp(14px,2.4cqw,36px)}.fact{display:grid;grid-template-columns:34px 1fr;gap:12px;padding:7px 0}.fact-icon{font-size:25px;color:#cad9e8}.fact label,.fact strong{display:block}.fact label{font-size:clamp(12px,1.5cqw,21px);color:#cad6e2}.fact strong{font-size:clamp(16px,2cqw,29px);line-height:1.25}.fact .green{color:#65ee7b}.fact .warn{color:#ffc247}.fact .red{color:#ff6473}.status-panel{display:flex;align-items:center;gap:15px;padding:16px;border:1px solid ${hue}80;border-radius:18px;background:linear-gradient(120deg,${hue}1c,#0c1926dd);min-height:130px}.status-icon{width:58px;height:58px;flex:none;border-radius:50%;display:grid;place-items:center;background:${hue};color:#06111b;font-size:32px;font-weight:bold}.status-panel h2{margin:0;font-size:clamp(19px,2.2cqw,31px);color:${hue}}.status-panel p{margin:5px 0 0;color:#d4dfeb;font-size:clamp(12px,1.5cqw,21px);line-height:1.4}.years{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.year{padding:14px;border:2px solid #34495d;border-radius:18px;background:linear-gradient(140deg,#111e2a,#08111b);min-width:0}.year.active{border-color:#52ed79;box-shadow:inset 0 0 18px #42e66b12}.year.risk,.year.exceeded,.year.invalid{border-color:#ff5366}.year.warning{border-color:#ffc247}.year-head{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:13px}.year-head b,.year-head span{display:block}.year-head b{font-size:clamp(17px,1.8cqw,25px)}.year-head span{color:#bdcada;font-size:clamp(10px,1.2cqw,16px)}.year-head em{font-style:normal;white-space:nowrap;border-radius:99px;background:#1a2938;color:#d7e1eb;padding:7px 10px;font-size:clamp(10px,1.1cqw,15px);font-weight:650}.year.active .year-head em{background:#08712c;color:#fff}.progress{height:13px;margin:12px 0;border-radius:9px;overflow:hidden;background:#4b5e70}.progress i{height:100%;display:block;border-radius:inherit}.usage{display:flex;justify-content:space-between;gap:6px;font-size:clamp(12px,1.3cqw,18px)}.usage b{color:#7aef8e;white-space:nowrap}.missing{font-size:13px;color:#ffc247;margin:10px 0 0}.year-bottom{display:grid;grid-template-columns:1fr 1fr;margin-top:12px;padding-top:10px;border-top:1px solid #526477}.year-bottom>div+div{border-left:1px solid #526477;padding-left:12px}.year-bottom small,.year-bottom b{display:block}.year-bottom small{font-size:clamp(10px,1.1cqw,15px);color:#c0ccda}.year-bottom b{font-size:clamp(13px,1.45cqw,20px);margin-top:3px;white-space:nowrap}.summary{display:grid;grid-template-columns:repeat(4,1fr);margin-top:18px;padding:13px 10px;border:1px solid #344a5d;border-radius:18px;background:linear-gradient(110deg,#101d29,#08121c)}.summary-item{display:flex;align-items:center;gap:12px;padding:4px clamp(8px,1.7cqw,25px);min-width:0}.summary-item+.summary-item{border-left:1px solid #394d60}.summary-icon{font-size:29px;color:#cfdeec}.summary-item label,.summary-item strong{display:block}.summary-item label{font-size:clamp(10px,1.2cqw,17px);color:#d1dce7;white-space:nowrap}.summary-item strong{font-size:clamp(14px,1.7cqw,24px);white-space:nowrap}.positive{color:#69ed7e}.negative{color:#ff6473}.warning-text{color:#ffc247}.config-error{padding:12px;margin:10px 0;background:#682530;border:1px solid #ff6473;border-radius:10px;color:#fff}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
      @container(max-width:740px){.card{padding:14px;border-radius:18px}.top{grid-template-columns:1fr;min-height:0}.vehicle-box{grid-row:1;height:100px;mask-image:linear-gradient(90deg,transparent,#000 15%)}.identity{grid-row:2}.brandbox{min-width:58px;min-height:42px;padding-right:8px}.logo{max-height:40px;max-width:58px}.heading h1{font-size:20px}.heading p{font-size:12px}.overview{grid-template-columns:minmax(150px,40%) 1fr;gap:10px;margin:12px 0}.gauge{width:min(39cqw,200px);min-width:145px}.gauge-label{font-size:12px}.gauge-value{font-size:25px}.gauge-limit{font-size:12px}.gauge-percent{font-size:18px}.gauge hr{margin:7px}.facts{padding-left:11px}.fact{grid-template-columns:24px 1fr;gap:6px;padding:5px 0}.fact-icon{font-size:19px}.fact label{font-size:10px}.fact strong{font-size:14px}.status-panel{grid-column:1/-1;min-height:0;padding:10px}.status-icon{width:38px;height:38px;font-size:22px}.status-panel h2{font-size:17px}.status-panel p{font-size:11px;margin-top:2px}.years{grid-template-columns:1fr;gap:8px}.year{padding:11px;border-radius:14px}.year-head{margin-bottom:6px}.year-head b{font-size:16px}.year-head span{font-size:10px}.year-head em{font-size:10px;padding:5px 8px}.progress{height:10px;margin:8px 0}.usage{font-size:12px}.year-bottom{margin-top:8px;padding-top:7px}.year-bottom small{font-size:10px}.year-bottom b{font-size:14px}.summary{grid-template-columns:repeat(2,1fr);margin-top:10px;padding:7px}.summary-item{padding:8px;gap:8px}.summary-item:nth-child(3){border-left:0;border-top:1px solid #394d60}.summary-item:nth-child(4){border-top:1px solid #394d60}.summary-icon{font-size:21px}.summary-item label{font-size:10px}.summary-item strong{font-size:13px}}
      @media(max-width:420px){.top{gap:4px}.overview{grid-template-columns:1fr 1fr}.gauge{width:42cqw;min-width:128px}.fact strong{font-size:12px}.fact label{font-size:9px}.summary-item{padding:7px 5px;gap:5px}.summary-icon{font-size:18px}.summary-item label{font-size:9px}.summary-item strong{font-size:12px}}
    </style><main class="card">
      <div class="top"><div class="identity"><div class="brandbox">${brandMarkup}</div><div class="heading"><h1>${title}</h1><p>${brand ? `<b>${brand}</b>` : ''}${escapeHtml(currentYear)}</p></div></div><div class="vehicle-box">${imageMarkup}</div></div>
      ${configError}${meterError}
      <section class="overview"><div class="gauge-wrap"><div class="gauge"><div class="gauge-inner"><span class="gauge-label">Total körsträcka</span><strong class="gauge-value">${totalDistance}</strong><span class="gauge-limit">av ${formatDistance(model.totalLimitKm, model.unit, 0)}</span><hr><span class="gauge-percent">${ringPercent}</span></div></div></div>
      <div class="facts"><div class="fact"><span class="fact-icon">▦</span><div><label>Avtalsperiod</label><strong>${lease}</strong></div></div><div class="fact"><span class="fact-icon">◢</span><div><label>Total gräns</label><strong>${formatDistance(model.totalLimitKm, model.unit, 0)} (${formatDistance(model.annualLimitKm, model.unit, 0)}/år)</strong></div></div><div class="fact"><span class="fact-icon">◉</span><div><label>Återstående totalt</label><strong class="${model.remainingTotalKm < 0 ? 'red' : 'green'}">${remainDistance}</strong></div></div><div class="fact"><span class="fact-icon">↗</span><div><label>Prognos vid avtalsslut</label><strong class="${model.status === 'risk' ? 'red' : model.status === 'warning' ? 'warn' : 'green'}">${forecast}</strong></div></div></div>
      <aside class="status-panel"><span class="status-icon">${['risk','invalid','warning','missing','pending','not-started'].includes(model.status) ? '!' : '✓'}</span><div><h2>${escapeHtml(model.statusTitle)}</h2><p>${escapeHtml(model.statusText)}</p></div></aside></section>
      <section class="years" aria-label="Årsöversikt">${yearCards}</section>
      <section class="summary"><div class="summary-item"><span class="summary-icon">◢</span><div><label>Genomsnitt per dag</label><strong>${avgDay}</strong></div></div><div class="summary-item"><span class="summary-icon">▦</span><div><label>Genomsnitt per månad</label><strong>${avgMonth}</strong></div></div><div class="summary-item"><span class="summary-icon">↗</span><div><label>Prognos total körsträcka</label><strong>${forecast}</strong></div></div><div class="summary-item"><span class="summary-icon">◎</span><div><label>Avvikelse mot gräns</label><strong class="${deviationClass}">${deviation}</strong></div></div></section>
    </main>`;
  }

  const HTMLElementBase = root?.HTMLElement || class {};
  class LeasingMileageCard extends HTMLElementBase {
    setConfig(config) {
      if (!config || typeof config !== 'object') throw new Error('Leasing Mileage Card requires a configuration object.');
      if (!config.entity) throw new Error('Set the odometer entity with the "entity" property.');
      this._config = { ...DEFAULTS, ...config };
      this._root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (this._config) this._render();
    }

    connectedCallback() {
      if (this._timer) return;
      this._timer = setInterval(() => { if (this._hass && this._config) this._render(); }, 60000);
    }

    disconnectedCallback() {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
    }

    getCardSize() { return 9; }
    getGridOptions() { return { columns: 12, rows: 9, min_columns: 6, min_rows: 5 }; }

    _render() {
      const entity = this._hass?.states?.[this._config.entity] || { state: 'unavailable' };
      const model = calculateMileage(this._config, entity, new Date());
      this._root.innerHTML = renderCard(this._config, model);
      this._root.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => {
        img.remove();
        const fallback = img.nextElementSibling;
        if (fallback) fallback.hidden = false;
      }, { once: true }));
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { calculateMileage, dateOnly, addYearsClamped, formatDistance, renderCard, numberOrNull };
  }

  if (root && root.customElements && !root.customElements.get('leasing-mileage-card')) {
    root.customElements.define('leasing-mileage-card', LeasingMileageCard);
    root.customCards = root.customCards || [];
    root.customCards.push({ type: 'leasing-mileage-card', name: 'Leasing Mileage Card', description: 'Generic contract mileage tracker with annual and total forecasts.' });
  }
})(typeof window !== 'undefined' ? window : null);
