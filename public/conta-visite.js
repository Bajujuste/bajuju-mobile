// Conta le visite a bajuju.it (tabella acquisition_events su Supabase).
// Una "sessione" = una persona che naviga sul sito finché non chiude la scheda.
(function () {
  try {
    var URL_RPC = "https://xwcbmsfsirggozpcskcz.supabase.co/rest/v1/rpc/record_acquisition_event";
    var KEY = "sb_publishable_Kg74KvC--sJpim0_tY7K0Q_YJcMqf9g";
    var sid = sessionStorage.getItem("bj_sid");
    var src = sessionStorage.getItem("bj_src");
    var utm = (new URLSearchParams(location.search).get("utm_source") || "").toLowerCase();
    if (!sid) {
      sid = crypto.randomUUID();
      var ref = "";
      try { ref = new URL(document.referrer).hostname; } catch (e) {}
      if (/(^|\.)bajuju\.(it|com)$/.test(ref)) ref = "";
      src = utm === "qr" ? "qr"
        : utm === "instagram" || /(^|\.)instagram\.com$/.test(ref) ? "instagram"
        : utm === "facebook" || /(^|\.)facebook\.com$/.test(ref) ? "facebook"
        : ref ? "altro sito" : "diretto o provenienza non disponibile";
      sessionStorage.setItem("bj_sid", sid);
      sessionStorage.setItem("bj_src", src);
    }
    fetch(URL_RPC, {
      method: "POST", keepalive: true,
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_session: sid, p_event: "page_view", p_platform: "web", p_domain: location.hostname, p_source: src || "" })
    }).catch(function () {});
  } catch (e) {}
})();
