import { useEffect, useState } from "react";
import { supabase } from "./api";
import "./marketing.css";
import { isPublicPagePath, pageChoices } from "./marketing-pages";
type Snippet = {
  id: string;
  name: string;
  notes: string;
  kind: string;
  vendorId: string;
  code: string;
  enabled: boolean;
  placement: string;
  category: string;
  scope: string;
  paths: string[];
};
type Page = Record<string, string | object>;
type Config = {
  defaults: Record<string, string>;
  pages: Record<string, Page>;
  snippets: Snippet[];
  verification: { name: string; content: string }[];
  robots: string;
  llms: string;
  sitemapExcludes: string[];
  redirects: { from: string; to: string; status: number }[];
};
type LiveCheck = {label:string;expected:string;actual:string;passed:boolean;verified_at:string};
type LiveReport = {section:string;path:string;passed:number;total:number;checks:LiveCheck[];note:string};
type Release = {
  id: number;
  revision: number;
  created_at: string;
  actor: string;
  action: string;
  section?: string | null;
};
const empty: Config = {
  defaults: {},
  pages: {},
  snippets: [],
  verification: [],
  robots: "",
  llms: "",
  sitemapExcludes: [],
  redirects: [],
};
const vendors = [
  ["custom", "Custom HTML"],
  ["google", "Google tag"],
  ["gtm", "Google Tag Manager"],
  ["meta", "Meta Pixel"],
  ["clarity", "Microsoft Clarity"],
  ["linkedin", "LinkedIn Insight"],
  ["tiktok", "TikTok Pixel"],
];
const newSnippet = (): Snippet => ({
  id: crypto.randomUUID(),
  name: "",
  notes: "",
  kind: "google",
  vendorId: "",
  code: "",
  enabled: true,
  placement: "head",
  category: "analytics",
  scope: "all",
  paths: [],
});
async function api(body: object) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch("https://vimbre.com/api/marketing-admin", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + data.session?.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!result.ok)
    throw Error(
      result.message ||
        (
          {
            conflict:
              "Settings changed in another session. Reload before saving.",
            access_denied: "Only Console Owners can manage marketing.",
            mfa_required: "Verify your sign in again.",
            not_live: "This snippet is already off or has not been published.",
          } as Record<string, string>
        )[result.code] ||
        "Could not complete your request. Try again.",
    );
  return result;
}
function Field({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
}) {
  return (
    <label>
      {label}
      {multiline ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
export function MarketingSeo({ role }: { role: string }) {
  const [config, setConfig] = useState<Config>(empty),
    [revision, setRevision] = useState(0),
    [history, setHistory] = useState<Release[]>([]),
    [tab, setTab] = useState("Tracking"),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [dirty, setDirty] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [snippet, setSnippet] = useState<Snippet | null>(null),
    [path, setPath] = useState("/"),
    [pageChoice, setPageChoice] = useState("/"),
    [seo, setSeo] = useState<Page>({}),
    [json, setJson] = useState(""),
    [preview, setPreview] = useState(""),
    [cachePending, setCachePending] = useState(false),
    [liveReport, setLiveReport] = useState<LiveReport|null>(null);
  async function load() {
    const r = await api({ action: "get" });
    const loaded: Config = { ...empty, ...r.data.configuration };
    setConfig(loaded);
    setSeo(loaded.pages[path] ?? {});
    setJson(loaded.pages[path]?.structuredData ? JSON.stringify(loaded.pages[path].structuredData,null,2) : "");
    setRevision(r.data.revision);
    setHistory(r.history?.data ?? []);
    setReady(true);
    setDirty(false);
    setLiveReport(null);
  }
  useEffect(() => {
    if (role === "owner") void load().catch((e) => setError(e.message));
  }, [role]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const pageScoped = ["Tracking","SEO","Verification"].includes(tab);
  const availablePages = pageChoices(Object.keys(config.pages));
  function changePage(next:string,choice?:string){
    if(choice)setPageChoice(choice);
    setPath(next);
    const data=config.pages[next]??{};
    setSeo(data);
    setJson(data.structuredData?JSON.stringify(data.structuredData,null,2):"");
    setLiveReport(null);
    setPreview("");
  }
  function choosePage(value:string){
    if(value==="custom")changePage("","custom");
    else changePage(value,value);
  }
  function change(next: Config) {
    setConfig(next);
    setDirty(true);
    setNotice("");
    setLiveReport(null);
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function save(next = config) {
    const r = await api({ action: "save", revision, configuration: next });
    setRevision(r.data.revision);
    setConfig({ ...empty, ...r.data.configuration });
    setDirty(false);
    return r.data.revision;
  }
  async function publish(section: string, next = config) {
    const rev = dirty || next !== config ? await save(next) : revision;
    if (!rev) throw Error("Save settings before publishing.");
    const r = await api({
      action: "publish_section",
      section,
      revision: rev,
      expectedRelease: history[0]?.id ?? 0,
    });
    setCachePending(r.cache === "pending");
    await load();
    setNotice(r.warning || "Published to the website. Use Check live output to verify the result.");
  }
  if (role !== "owner") return <h1>You do not have access</h1>;
  return (
    <section className="marketing">
      <div className="marketing-heading">
        <div>
          <p className="eyebrow">Website</p>
          <h1 id="page-title" tabIndex={-1}>
            Marketing and SEO
          </h1>
        </div>

      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {cachePending && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const r = await api({ action: "purge" });
              setCachePending(r.cache === "pending");
              setNotice(r.warning || "Cache refreshed.");
            })
          }
        >
          Retry cache refresh
        </button>
      )}
      {!ready ? (!error || busy ? (
        <p role="status">Loading settings…</p>
      ) : (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void run(load)}
        >
          Retry
        </button>
      )) : (
        <>
          <nav className="marketing-tabs" aria-label="Marketing sections">
            {[
              "Tracking",
              "SEO",
              "Verification",
              "Crawlers",
              "Redirects",
              "History",
            ].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                className="secondary"
                onClick={() => {
                  setTab(t);
                  setSnippet(null);
                }}
              >
                {t}
              </button>
            ))}
          </nav>
          {pageScoped && (
            <section className="card marketing-page-picker" aria-label="Public page selection">
              <div className="marketing-page-picker-intro">
                <h2>Page selection</h2>
                <p className="muted">Choose a page once to manage its settings and verify the same page on the live website.</p>
              </div>
              <div className="marketing-page-picker-fields">
                <label htmlFor="marketing-page-select">Page
                  <select id="marketing-page-select" value={pageChoice} onChange={e=>choosePage(e.target.value)}>
                    {availablePages.map(p=><option key={p.path} value={p.path}>{p.label}</option>)}
                    <option value="custom">Custom page path…</option>
                  </select>
                </label>
                {pageChoice==="custom"&&<label htmlFor="marketing-custom-path">Custom page path
                  <input id="marketing-custom-path" value={path} placeholder="/example-page" spellCheck={false} aria-invalid={!isPublicPagePath(path)} onChange={e=>changePage(e.target.value)}/>
                </label>}
              </div>
              {pageChoice==="custom"&&!isPublicPagePath(path)&&<p className="marketing-page-warning" role="status">Enter a public path starting with / (without query parameters).</p>}
              <p className="marketing-page-current">Selected path: <strong>{path||"None"}</strong></p>
            </section>
          )}
          {tab === "Tracking" && (
            <>
              <div className="marketing-heading">
                <h2>Tracking snippets</h2>
                <button
                  className="secondary"
                  onClick={() => setSnippet(newSnippet())}
                >
                  Add snippet
                </button>
              </div>
              {!config.snippets.length && (
                <p>
                  Add a tracking ID or a custom snippet. Optional tracking waits
                  for cookie consent.
                </p>
              )}
              {config.snippets.map((s) => (
                <article className="card marketing-row" key={s.id}>
                  <div>
                    <h3>{s.name}</h3>
                    <p>
                      {s.enabled ? "Enabled" : "Disabled"} · {s.category} ·{" "}
                      {s.scope === "all"
                        ? "All public pages"
                        : s.paths.join(", ")}
                    </p>
                  </div>
                  <div className="marketing-actions">
                    <button
                      className="secondary"
                      onClick={() => setSnippet({ ...s })}
                    >
                      Edit
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const r = await api({
                            action: "kill",
                            id: s.id,
                            expectedRelease: history[0]?.id ?? 0,
                          });
                          const next = await api({ action: "get" });
                          setHistory(next.history?.data ?? []);
                          setCachePending(r.cache === "pending");
                          setNotice(
                            r.warning ||
                              "Snippet disabled on the live website. Update the draft before publishing again.",
                          );
                        })
                      }
                    >
                      Disable live snippet
                    </button>
                    <button
                      className="secondary"
                      onClick={() =>
                        change({
                          ...config,
                          snippets: config.snippets.filter(
                            (x) => x.id !== s.id,
                          ),
                        })
                      }
                    >
                      Delete
                    </button>
                    <button
                      className="secondary"
                      disabled={busy || !isPublicPagePath(path)}
                      onClick={() =>
                        void run(async () => {
                          const r = await api({
                            action: "check",
                            id: s.id,
                            path,
                          });
                          setNotice(
                            r.status >= 300
                              ? "Page returned status " + r.status
                              : r.present
                                ? "Snippet found in the live HTML."
                                : "Snippet is absent from the live HTML.",
                          );
                        })
                      }
                    >
                      Check live page
                    </button>
                  </div>
                </article>
              ))}
              {snippet && (
                <form
                  className="card marketing-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    change({
                      ...config,
                      snippets: [
                        ...config.snippets.filter((s) => s.id !== snippet.id),
                        {
                          ...snippet,
                          paths: snippet.paths
                            .map((p) => p.trim())
                            .filter(Boolean),
                        },
                      ],
                    });
                    setSnippet(null);
                  }}
                >
                  <h2>
                    {config.snippets.some((s) => s.id === snippet.id)
                      ? "Edit snippet"
                      : "Add snippet"}
                  </h2>
                  <Field
                    label="Name"
                    value={snippet.name}
                    onChange={(v) => setSnippet({ ...snippet, name: v })}
                  />
                  <label>
                    Provider
                    <select
                      value={snippet.kind}
                      onChange={(e) =>
                        setSnippet({
                          ...snippet,
                          kind: e.target.value,
                          category:
                            e.target.value === "google" ||
                            e.target.value === "clarity"
                              ? "analytics"
                              : "marketing",
                        })
                      }
                    >
                      {vendors.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  {snippet.kind === "custom" ? (
                    <Field
                      label="HTML or script"
                      value={snippet.code}
                      multiline
                      onChange={(v) => setSnippet({ ...snippet, code: v })}
                    />
                  ) : (
                    <Field
                      label="Tracking ID"
                      value={snippet.vendorId}
                      onChange={(v) =>
                        setSnippet({
                          ...snippet,
                          vendorId: v.trim(),
                          category: v.trim().startsWith("AW-")
                            ? "marketing"
                            : snippet.category,
                        })
                      }
                    />
                  )}
                  <Field
                    label="Notes"
                    value={snippet.notes}
                    multiline
                    onChange={(v) => setSnippet({ ...snippet, notes: v })}
                  />
                  <div className="marketing-grid">
                    <label>
                      Placement
                      <select
                        value={snippet.placement}
                        onChange={(e) =>
                          setSnippet({ ...snippet, placement: e.target.value })
                        }
                      >
                        <option value="head">Head</option>
                        <option value="body_start">Start of body</option>
                        <option value="body_end">End of body</option>
                      </select>
                    </label>
                    <label>
                      Consent
                      <select
                        value={snippet.category}
                        onChange={(e) =>
                          setSnippet({ ...snippet, category: e.target.value })
                        }
                      >
                        {snippet.kind === "custom" && (
                          <option value="necessary">Necessary</option>
                        )}
                        <option value="analytics">Analytics</option>
                        <option value="marketing">Marketing</option>
                      </select>
                    </label>
                    <label>
                      Pages
                      <select
                        value={snippet.scope}
                        onChange={(e) =>
                          setSnippet({ ...snippet, scope: e.target.value })
                        }
                      >
                        <option value="all">All public pages</option>
                        <option value="include">Only these paths</option>
                        <option value="exclude">Except these paths</option>
                      </select>
                    </label>
                  </div>
                  {snippet.scope !== "all" && (
                    <Field
                      label="Paths, one per line. Use /blog/* for all articles."
                      value={snippet.paths.join("\n")}
                      multiline
                      onChange={(v) =>
                        setSnippet({ ...snippet, paths: v.split("\n") })
                      }
                    />
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={snippet.enabled}
                      onChange={(e) =>
                        setSnippet({ ...snippet, enabled: e.target.checked })
                      }
                    />{" "}
                    Enabled
                  </label>
                  <div className="marketing-actions">
                    <button disabled={!snippet.name.trim()}>
                      Apply to draft
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setSnippet(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
          {tab === "SEO" && (
            <>
              <section className="card marketing-form">
                <h2>Website defaults</h2>
                {[
                  ["titleTemplate", "Title template, use {title}"],
                  ["description", "Meta description"],
                  ["socialImage", "Social image URL"],
                  ["favicon", "Favicon URL"],
                ].map(([k, l]) => (
                  <Field
                    key={k}
                    label={l}
                    value={config.defaults[k] ?? ""}
                    onChange={(v) =>
                      change({
                        ...config,
                        defaults: { ...config.defaults, [k]: v },
                      })
                    }
                  />
                ))}
              </section>
              <section className="card marketing-form">
                <h2>Page settings</h2>
                <p className="muted">Editing <strong>{path || "no page selected"}</strong>. {config.pages[path] ? "A draft override exists for this page." : "This page uses the website defaults."} Apply changes to the draft before switching pages.</p>
                {[
                  ["title", "Title"],
                  ["description", "Meta description"],
                  ["canonical", "Canonical URL"],
                  ["ogTitle", "Social title"],
                  ["ogDescription", "Social description"],
                  ["ogImage", "Social image URL"],
                ].map(([k, l]) => (
                  <Field
                    key={k}
                    label={l}
                    value={String(seo[k] ?? "")}
                    onChange={(v) => setSeo({ ...seo, [k]: v })}
                  />
                ))}
                <label>
                  Search visibility
                  <select
                    value={String(seo.robots ?? "index,follow")}
                    onChange={(e) => setSeo({ ...seo, robots: e.target.value })}
                  >
                    {[
                      "index,follow",
                      "noindex,follow",
                      "index,nofollow",
                      "noindex,nofollow",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Twitter card
                  <select
                    value={String(seo.twitterCard ?? "summary_large_image")}
                    onChange={(e) =>
                      setSeo({ ...seo, twitterCard: e.target.value })
                    }
                  >
                    <option value="summary_large_image">Large image</option>
                    <option value="summary">Summary</option>
                  </select>
                </label>
                <Field
                  label="JSON LD structured data"
                  value={json}
                  multiline
                  onChange={setJson}
                />
                <div className="marketing-actions">
                  <button
                    disabled={!isPublicPagePath(path)}
                    onClick={() => {
                      try {
                        const next = { ...seo };
                        if (json.trim()) next.structuredData = JSON.parse(json);
                        else delete next.structuredData;
                        change({
                          ...config,
                          pages: { ...config.pages, [path]: next },
                        });
                        setNotice("Page settings added to draft.");
                      } catch {
                        setError("Enter valid JSON for structured data.");
                      }
                    }}
                  >
                    Apply to draft
                  </button>
                  <button
                    className="secondary"
                    disabled={!isPublicPagePath(path)}
                    onClick={() => {
                      const pages = { ...config.pages };
                      delete pages[path];
                      change({ ...config, pages });
                      setSeo({});
                    }}
                  >
                    Remove override
                  </button>
                  <button
                    className="secondary"
                    disabled={busy || !isPublicPagePath(path)}
                    onClick={() =>
                      void run(async () => {
                        const r = await api({
                          action: "preview",
                          path,
                          configuration: config,
                        });
                        setPreview(r.html);
                      })
                    }
                  >
                    Preview saved fields
                  </button>
                </div>
              </section>
            </>
          )}
          {tab === "Verification" && (
            <section className="card marketing-form">
              <h2>Property verification</h2>
              {config.verification.map((v, i) => (
                <div key={i} className="marketing-grid">
                  <Field
                    label="Tag name"
                    value={v.name}
                    onChange={(name) =>
                      change({
                        ...config,
                        verification: config.verification.map((x, n) =>
                          n === i ? { ...x, name } : x,
                        ),
                      })
                    }
                  />
                  <Field
                    label="Verification value"
                    value={v.content}
                    onChange={(content) =>
                      change({
                        ...config,
                        verification: config.verification.map((x, n) =>
                          n === i ? { ...x, content } : x,
                        ),
                      })
                    }
                  />
                  <button
                    className="secondary"
                    onClick={() =>
                      change({
                        ...config,
                        verification: config.verification.filter(
                          (_, n) => n !== i,
                        ),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                className="secondary"
                onClick={() =>
                  change({
                    ...config,
                    verification: [
                      ...config.verification,
                      { name: "google-site-verification", content: "" },
                    ],
                  })
                }
              >
                Add verification tag
              </button>
            </section>
          )}
          {tab === "Crawlers" && (
            <section className="card marketing-form">
              <h2>Crawler settings</h2>
              <Field
                label="robots.txt override. Leave blank to retain existing rules."
                value={config.robots}
                multiline
                onChange={(robots) => change({ ...config, robots })}
              />
              <Field
                label="Exclude from automatic sitemap, one path per line"
                value={config.sitemapExcludes.join("\n")}
                multiline
                onChange={(v) =>
                  change({
                    ...config,
                    sitemapExcludes: v.split("\n").filter(Boolean),
                  })
                }
              />
              <p>Pages marked noindex are excluded automatically.</p>
              <Field
                label="llms.txt override. Leave blank to retain Vimbre's existing public description."
                value={config.llms ?? ""}
                multiline
                onChange={(llms) => change({ ...config, llms })}
              />
              <div className="marketing-crawler-links">
                <a href="https://vimbre.com/llms.txt" target="_blank" rel="noopener noreferrer">View live llms.txt</a>
                <a href="https://vimbre.com/robots.txt" target="_blank" rel="noopener noreferrer">View live robots.txt</a>
                <a href="https://vimbre.com/sitemap.xml" target="_blank" rel="noopener noreferrer">View live sitemap.xml</a>
              </div>
              <p className="muted">Publish Crawlers to update llms.txt, robots.txt, and sitemap exclusions together. Other Marketing & SEO sections remain unchanged.</p>

            </section>
          )}
          {tab === "Redirects" && (
            <section className="card marketing-form">
              <h2>Redirects</h2>
              {config.redirects.map((r, i) => (
                <div className="marketing-grid" key={i}>
                  <Field
                    label="From path"
                    value={r.from}
                    onChange={(from) =>
                      change({
                        ...config,
                        redirects: config.redirects.map((x, n) =>
                          n === i ? { ...x, from } : x,
                        ),
                      })
                    }
                  />
                  <Field
                    label="To path"
                    value={r.to}
                    onChange={(to) =>
                      change({
                        ...config,
                        redirects: config.redirects.map((x, n) =>
                          n === i ? { ...x, to } : x,
                        ),
                      })
                    }
                  />
                  <label>
                    Type
                    <select
                      value={r.status}
                      onChange={(e) =>
                        change({
                          ...config,
                          redirects: config.redirects.map((x, n) =>
                            n === i
                              ? { ...x, status: Number(e.target.value) }
                              : x,
                          ),
                        })
                      }
                    >
                      <option value={301}>301 Permanent</option>
                      <option value={302}>302 Temporary</option>
                    </select>
                  </label>
                  <button
                    className="secondary"
                    onClick={() =>
                      change({
                        ...config,
                        redirects: config.redirects.filter((_, n) => n !== i),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                className="secondary"
                onClick={() =>
                  change({
                    ...config,
                    redirects: [
                      ...config.redirects,
                      { from: "", to: "", status: 301 },
                    ],
                  })
                }
              >
                Add redirect
              </button>
            </section>
          )}
          {tab === "History" && (
            <section className="card marketing-form">
              <h2>Published versions</h2>
              {!history.length && <p>No versions published yet.</p>}
              {history.map((r, i) => (
                <article className="marketing-row" key={r.id}>
                  <div>
                    <strong>
                      Revision {r.revision}
                      {i === 0 ? " · Live" : ""}
                    </strong>
                    <p>
                      {r.actor} · {r.section ? `${r.section} · ` : ""}
                      {r.action === "kill"
                        ? "Disabled snippet"
                        : r.action === "rollback"
                          ? "Restored version"
                          : "Published"}{" "}
                      · {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    className="secondary"
                    disabled={busy || i === 0}
                    onClick={() =>
                      void run(async () => {
                        const result = await api({
                          action: "rollback",
                          revision: r.revision,
                          expectedRelease: history[0].id,
                        });
                        await load();
                        setCachePending(result.cache === "pending");
                        setNotice(
                          result.warning || "Previous version restored.",
                        );
                      })
                    }
                  >
                    Restore version
                  </button>
                </article>
              ))}
            </section>
          )}
          {tab !== "History" && (
            <section className="card marketing-form marketing-live-check" aria-labelledby="marketing-live-title">
              <div className="marketing-heading">
                <div>
                  <h2 id="marketing-live-title">Verify live website</h2>
                  <p className="muted">Compares the latest published settings with the real website. Unsaved changes are not tested.</p>
                </div>
                <button className="secondary" disabled={busy || (pageScoped && !isPublicPagePath(path))}
                  onClick={() => void run(async () => {
                    const result = await api({action:"verify_live",section:tab,path});
                    setLiveReport(result.data as LiveReport);
                  })}>
                  Check live output
                </button>
              </div>
              {liveReport&&liveReport.section===tab&&(
                <div className="marketing-live-results" aria-live="polite">
                  <p className="marketing-live-summary"><strong>{liveReport.passed} of {liveReport.total} checks passed</strong>
                    <span>Verified against {liveReport.path==="/"?"home":liveReport.path}</span></p>
                  {liveReport.checks.length===0&&<p>No published settings were found to compare in this section.</p>}
                  <div className="marketing-live-list">
                    {liveReport.checks.map((check,i)=>(
                      <details key={i} className={check.passed?"marketing-check-pass":"marketing-check-fail"}>
                        <summary><span aria-hidden="true">{check.passed?"✓":"!"}</span> {check.label}
                          <strong>{check.passed?"Matches live":"Does not match"}</strong></summary>
                        <div><p><strong>Expected</strong><code>{check.expected}</code></p>
                          <p><strong>Live website</strong><code>{check.actual}</code></p></div>
                      </details>
                    ))}
                  </div>
                  <p className="muted">{liveReport.note}</p>
                </div>
              )}
            </section>
          )}
          {preview && (
            <section className="card marketing-form">
              <div className="marketing-heading">
                <h2>Draft preview</h2>
                <button className="secondary" onClick={() => setPreview("")}>
                  Close preview
                </button>
              </div>
              <iframe
                title="Draft website preview"
                sandbox=""
                srcDoc={preview}
              />
              <details>
                <summary>View generated HTML</summary>
                <pre>{preview}</pre>
              </details>
              <p>Scripts are disabled in this preview.</p>
            </section>
          )}
        <div className="marketing-actions marketing-footer">
          <button
            disabled={busy || !dirty}
            className="secondary"
            onClick={() =>
              void run(async () => {
                await save();
                setNotice("Draft saved.");
              })
            }
          >
            Save draft
          </button>
          {tab !== "History" && (
            <button
              className="marketing-publish"
              disabled={busy || (!dirty && (!revision || revision === history[0]?.revision))}
              onClick={() => void run(() => publish(tab))}
            >
              Publish {tab}
            </button>
          )}
        </div>
        </>
      )}
    </section>
  );
}
