// Address lookup on /notice-of-property-value/: the current city value, then the right appeal form.
(function () {
  "use strict";
  const API = "https://api.nychousingdata.com/v1";
  const form = document.getElementById("noticeForm");
  const input = document.getElementById("noticeSearch");
  const button = form && form.querySelector("button");
  const status = document.getElementById("noticeStatus");
  const list = document.getElementById("noticeChoices");
  const card = document.getElementById("noticeResult");
  if (!form || !input || !button || !status || !list || !card) return;

  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  let latest = 0;

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  async function get(path) {
    const res = await fetch(API + path, { signal: AbortSignal.timeout(12000) });
    if (res.status === 429) throw new Error("busy");
    if (!res.ok) throw new Error("failed");
    return res.json();
  }

  // Forms per the Tax Commission's TC600 guide: TC108 for all of Class 1 (its small condos too),
  // TC109 for other condos, TC101 for co-op and rental buildings.
  function appeal(item) {
    const taxClass = String(item.tax_class || "");
    const coop = /coop_building/.test(item.property_kind || "");
    if (taxClass.startsWith("1")) return { form: "TC108", due: "March 15, 2027", who: "" };
    if (coop) return { form: "TC101", due: "March 1, 2027", who: "The co-op does this for the whole building, so ask your board or managing agent." };
    if (/^R/.test(item.bldg_class || "")) return { form: "TC109", due: "March 1, 2027", who: "A condo board can do this for several apartments at once, so ask yours first." };
    return { form: "TC101", due: "March 1, 2027", who: "" };
  }

  function secondHome(item) {
    if (!item.in_scope) return null;
    const p = el("p");
    const link = el("a");
    link.href = "../pied-a-terre/?bbl=" + encodeURIComponent(item.bbl);
    if (/coop_building/.test(item.property_kind)) {
      p.append("For the second-home tax, the city looks at each apartment on its own. ");
      link.textContent = "Look up your apartment";
    } else {
      const line = item.schedule_type === "house_1_to_3" ? 5000000 : 1000000;
      p.append(item.finmkttot >= line
        ? `This is high enough for the city’s second-home tax, which starts at $${line / 1e6} million for this kind of home. Primary residences don’t pay it. `
        : `This is too low for the city’s second-home tax, which starts at $${line / 1e6} million for this kind of home. `);
      link.textContent = "See the full result";
    }
    p.append(link, ".");
    return p;
  }

  function show(item, detail) {
    const coop = /coop_building/.test(item.property_kind || "");
    const a = appeal(item);
    const value = Number(item.finmkttot) || 0;
    const before = Number(detail && detail.assessment && detail.assessment.pymkttot) || 0;
    card.replaceChildren();
    const heading = el("h2", item.full_address);
    heading.tabIndex = -1;
    card.append(heading);
    card.append(el("p", coop ? "What the city says the whole building is worth, 2026–27" : "What the city says it’s worth, 2026–27", "notice-label"));
    card.append(el("p", value ? usd(value) : "No value listed", "notice-value"));
    if (value && before) {
      card.append(el("p", before === value ? "The same as the year before." : `The year before it was ${usd(before)}.`));
    }
    card.append(el("p", "In mid-January the city will mail a new value, for the tax year that starts July 1, 2027."));
    const file = el("p");
    file.append("If you want to appeal that one, send ", el("strong", "Form " + a.form), " to the Tax Commission. It has to arrive by ", el("strong", a.due), ".", a.who ? " " + a.who : "");
    card.append(file);
    const second = secondHome(item);
    if (second) card.append(second);
    card.hidden = false;
    list.hidden = true;
    status.textContent = "";
    heading.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
  }

  async function choose(item) {
    const run = ++latest;
    status.textContent = "Loading…";
    const detail = await get("/parcel/" + encodeURIComponent(item.bbl)).catch(() => null);
    if (run === latest) show(item, detail);
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    const q = input.value.trim();
    card.hidden = true;
    list.hidden = true;
    if (q.length < 3) {
      status.textContent = "Enter a street address, such as 101 Central Park West.";
      return;
    }
    const run = ++latest;
    button.disabled = true;
    status.textContent = "Searching…";
    try {
      const results = (await get("/autocomplete?limit=10&q=" + encodeURIComponent(q))).results || [];
      if (run !== latest) return;
      if (!results.length) {
        status.textContent = "No home found at that address. Try only the house number and street. Shops, offices and other commercial property are not included.";
        return;
      }
      status.textContent = results.length === 10
        ? "Choose your home. If it is not listed, add the apartment number and search again."
        : "Choose your home.";
      list.replaceChildren(...results.map(function (item) {
        const li = el("li");
        const pick = el("button");
        pick.type = "button";
        pick.append(el("span", item.full_address), el("span", [item.borough_name, item.zip_code].filter(Boolean).join(" ")));
        pick.addEventListener("click", () => choose(item));
        li.append(pick);
        return li;
      }));
      list.hidden = false;
    } catch (error) {
      if (run === latest) {
        status.textContent = error.message === "busy"
          ? "Too many searches at once. Wait a minute and try again."
          : "The lookup is not responding. Check your connection and try again.";
      }
    } finally {
      button.disabled = false;
    }
  });
})();
