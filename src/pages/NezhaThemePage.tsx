// @ts-nocheck
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

declare global {
  interface Window {
    Vue: any;
    echarts: any;
    $: any;
    __nezhaVue?: any;
  }
}

const loadAsset = (tag: "script" | "link", attrs: Record<string, string>) => {
  const key = `${tag}:${Object.values(attrs).join("|")}`;
  if (document.querySelector(`[data-nezha="${key}"]`)) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    el.setAttribute("data-nezha", key);
    if (tag === "script") {
      (el as HTMLScriptElement).onload = () => resolve();
      (el as HTMLScriptElement).onerror = () => reject(new Error(`failed: ${attrs.src}`));
    } else {
      resolve();
    }
    document.head.appendChild(el);
  });
};

const loadScriptWithFallback = async (sources: string[]) => {
  let lastError: unknown = null;
  for (const src of sources) {
    try {
      await loadAsset("script", { src });
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("failed to load script");
};

const NODES_CACHE_KEY = "nezha_theme_nodes_cache_v1";
const NODES_CACHE_TTL_MS = 5 * 60 * 1000;

const TEMPLATE = `
<div translate="no" class="notranslate nezha-root">
  <div class="ui large top fixed menu nb-menu" style="z-index:9999999;">
    <div class="ui container">
      <a class="item brand-title" href="/" :title="sitename">@#sitename#@</a>
      <a class='item' href="/"><i class="home icon"></i>首页</a>
      <a href="/network" class="item"><i class="bi bi-hdd-network icon"></i>网络</a>
      <template v-if="me">
        <div class="item right item-right ui simple dropdown">
          <div class="text"><i class="user icon" style="margin-right:3px"></i>@#me#@<i class="dropdown icon"></i></div>
          <div class="menu">
            <a class="item" href="/admin"><i class="terminal icon"></i>管理后台</a>
            <a class="item" href="/api/logout"><i class="logout icon"></i>注销</a>
          </div>
        </div>
      </template>
      <template v-else>
        <a href="/admin" class="item right item-right" style="padding-right:1.2rem"><i class="sign-in icon"></i>登录</a>
      </template>
    </div>
  </div>

  <div class="nb-container" v-if="initialLoading">
    <div class="ui container">
      <div class="nezha-initial-loader">
        <div class="nezha-initial-loader-inner">
          <div class="nezha-spinner" aria-hidden="true"></div>
          <div class="nezha-loading-text">正在加载节点数据...</div>
        </div>
      </div>
    </div>
  </div>

  <div class="nb-container" v-if="!initialLoading && page==='home'">
    <div class="ui container">
      <template v-if="groups">
        <div class="ui styled fluid accordion" v-for="group in groups" :key="group.Tag||'default'">
          <div class="active title"><i class="dropdown icon"></i>@#(group.Tag!==''?group.Tag:'默认')#@</div>
          <div class="active content">
            <div class="ui four stackable status cards">
              <div v-for="server in group.data" :key="server.ID" :id="server.ID" class="ui card">
                <div class="content" v-if="server.Host" style="margin-top: 10px; padding-bottom: 5px">
                  <div class="header">
                    <div class="server-title-row">
                      <span class="server-region" style="margin-right:6px">@#server.Host.Region#@</span>
                      <i v-if='isWindowsPlatform(server.Host.Platform)' class="windows icon"></i>
                      <i v-else-if='getFontLogoClass(server.Host.Platform) == "" && server.State.Uptime > 0' class="fl-tux"></i>
                      <i v-else :class="'fl-' + getFontLogoClass(server.Host.Platform)"></i>
                      <span class="server-name-wrap">
                        <span class="server-name-text" :title="server.Name">@#server.Name#@</span>
                        <span class="server-tags-wrap" v-if="server.Tags && server.Tags.length">
                          <span class="server-tag-item" :class="getTagToneClass(tag, idx)" :style="getTagColorStyle(tag)" v-for="(tag, idx) in getDisplayTags(server.Tags)" :key="server.ID + '-tag-' + idx" :title="getTagTitle(tag)">@#formatTagText(tag)#@</span>
                        </span>
                      </span>
                      <i @click="togglePopup($event, server.ID)" :id="'info-'+server.ID" aria-expanded="false" class="nezha-secondary-font info circle icon"></i>
                    </div>
                    <div class="ui content popup" :id="'popup-'+server.ID" :class="{ 'visible': isActive(server.ID) }" style="margin-bottom: 0;">
                      <i class="closePopup window close icon" @click="closePopup(server.ID)"></i>
                      平台: @#server.Host.OS#@ [<span v-if="server.Host.Virtualization">@#server.Host.Virtualization#@:</span>@#server.Host.Arch#@]<br />
                      CPU: @#server.Host.CPU#@<br />
                      <template v-if="server.Host.GPU && server.Host.GPU!=='None'">GPU: @#server.Host.GPU#@<br /></template>
                      硬盘已用: @#formatByteSize(server.State.DiskUsed)#@/@#formatByteSize(server.Host.DiskTotal)#@<br />
                      内存已用: @#formatByteSize(server.State.MemUsed)#@/@#formatByteSize(server.Host.MemTotal)#@<br />
                      交换已用: <template v-if="server.Host.SwapTotal===0">OFF</template><template v-else>@#formatByteSize(server.State.SwapUsed)#@/@#formatByteSize(server.Host.SwapTotal)#@</template><br />
                      网络传输: <i class="bi bi-arrow-down-circle-fill"></i>@#formatByteSize(server.State.NetInTransfer)#@ <i class="bi bi-arrow-up-circle-fill"></i>@#formatByteSize(server.State.NetOutTransfer)#@<br />
                      负载: @#toFixed2(server.State.Load1)#@/@#toFixed2(server.State.Load5)#@/@#toFixed2(server.State.Load15)#@<br />
                      进程数: @#server.State.ProcessCount#@<br />
                      连接数: TCP @#server.State.TcpConnCount#@ / UDP @#server.State.UdpConnCount#@<br />
                      启动时间: @#new Date((Date.now()/1000-server.State.Uptime)*1000).toLocaleString()#@<br />
                      最后活跃: @#new Date(server.LastActive).toLocaleString()#@<br />
                      <div
                        v-if="hasPingChart(server.ID)"
                        class="chartbox"
                        :ref="'chart'+server.ID"
                        style="width:100%;height:auto;margin-bottom:2px;"
                      ></div>
                    </div>
                    <div class="ui divider" style="margin-bottom: 5px"></div>
                  </div>
                  <div class="description">
                    <div class="ui grid">
                      <div class="three wide column">CPU</div><div class="thirteen wide column"><div :class="formatPercent(server.live,server.State.CPU,100).class"><div class="bar" :style="formatPercent(server.live,server.State.CPU,100).style"><small>@#parseInt(server.State.CPU?server.State.CPU:0)#@%</small></div></div></div>
                      <div class="three wide column">内存</div><div class="thirteen wide column"><div :class="formatPercent(server.live,server.State.MemUsed,server.Host.MemTotal).class"><div class="bar" :style="formatPercent(server.live,server.State.MemUsed,server.Host.MemTotal).style"><small>@#parseInt(server.Host.MemTotal?server.State.MemUsed/server.Host.MemTotal*100:0)#@%</small></div></div></div>
                      <div class="three wide column">交换</div><div class="thirteen wide column"><div :class="formatPercent(server.live,server.State.SwapUsed,server.Host.SwapTotal||1).class"><div class="bar" :style="formatPercent(server.live,server.State.SwapUsed,server.Host.SwapTotal||1).style"><small v-if="server.Host.SwapTotal===0">OFF</small><small v-else>@#parseInt(server.State.SwapUsed/server.Host.SwapTotal*100)#@%</small></div></div></div>
                      <div class="three wide column">硬盘</div><div class="thirteen wide column"><div :class="formatPercent(server.live,server.State.DiskUsed,server.Host.DiskTotal).class"><div class="bar" :style="formatPercent(server.live,server.State.DiskUsed,server.Host.DiskTotal).style"><small>@#parseInt(server.Host.DiskTotal?server.State.DiskUsed/server.Host.DiskTotal*100:0)#@%</small></div></div></div>
                      <div class="three wide column">网速</div><div class="thirteen wide column"><i class="bi bi-arrow-down-circle-fill"></i>@#formatByteSize(server.State.NetInSpeed)#@/s <i class="bi bi-arrow-up-circle-fill"></i>@#formatByteSize(server.State.NetOutSpeed)#@/s</div>
                      <div class="three wide column">流量</div><div class="thirteen wide column"><i class="bi bi-arrow-down-circle-fill"></i>@#formatByteSize(server.State.NetInTransfer)#@ <i class="bi bi-arrow-up-circle-fill"></i>@#formatByteSize(server.State.NetOutTransfer)#@</div>
                      <div class="three wide column">信息</div><div class="thirteen wide column"><i class="bi bi-cpu-fill" style="font-size:1.1rem;color:#4a86e8"></i>@#server.Host.Cores#@ Cores <i class="bi bi-memory" style="font-size:1.1rem;color:#00ac0d"></i>@#getK2Gb(server.Host.MemTotal)#@ <i class="bi bi-hdd" style="font-size:1.1rem;color:#e41e10"></i>@#getK2Gb(server.Host.DiskTotal)#@</div>
                      <div class="three wide column">负载</div><div class="thirteen wide column"><i class="bi bi-activity" style="font-size:1.1rem;color:#e41e10"></i>@#toFixed2(server.State.Load1)#@ | @#toFixed2(server.State.Load5)#@ | @#toFixed2(server.State.Load15)#@</div>
                      <div class="three wide column">在线</div><div class="thirteen wide column"><i class="clock icon"></i>@#secondToDate(server.State.Uptime)#@<span v-if="getExpireDisplay(server.ExpiredAt)"> | @#getExpireDisplay(server.ExpiredAt)#@</span></div>
                    </div>
                  </div>
                </div>
                <div class="content" v-else><p>@#server.Name#@</p><p>服务器已离线</p></div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>

  <div class="nb-container" v-if="!initialLoading && page==='network'">
    <div class="ui container">
      <div class="service-status">
        <table class="ui celled table">
          <button
            class="ui nezha-primary-btn button"
            v-for="server in getLiveServers()"
            :key="server.ID"
            style="margin-top:3px"
            @click="redirectNetwork(server.ID)"
          >@#server.Name#@ &nbsp;@#server.Host.Region#@</button>
        </table>
        <div class="ui message" v-if="getLiveServers().length===0" style="margin-top:10px;">暂无在线节点</div>
      </div>
    </div>
    <div class="ui container"><div ref="chartDom" style="margin-top:15px;height:auto;overflow:hidden"></div></div>
  </div>

  <div class="ui inverted vertical footer segment"><div class="ui center aligned is-size-7 container"><b>© <a style="color:white" href="/">@#sitename#@</a></b> | <small>Powered by <a href="https://github.com/komari-monitor/komari" style="color:white" target="_blank">Komari Monitor</a>.</small> <small>| Theme by TF-Nezha</small></div></div>
</div>
`;

const NezhaThemePage = () => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();

  useEffect(() => {
    let disposed = false;
    const boot = async () => {
      document.documentElement.setAttribute("nz-theme", window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      await Promise.all([
        loadAsset("link", { rel: "stylesheet", href: "https://cdn.jsdelivr.net/npm/semantic-ui@2.4.0/dist/semantic.min.css" }),
        loadAsset("link", { rel: "stylesheet", href: "https://cdn.jsdelivr.net/npm/font-logos@0.17.0/assets/font-logos.css" }),
        loadAsset("link", { rel: "stylesheet", href: "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" }),
        loadAsset("link", { rel: "stylesheet", href: "/theme-default.css?v=20260531" }),
      ]);
      await loadScriptWithFallback([
        "https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js",
        "https://unpkg.com/jquery@3.7.1/dist/jquery.min.js",
      ]);
      await Promise.all([
        loadScriptWithFallback([
          "https://cdn.jsdelivr.net/npm/semantic-ui@2.4.0/dist/semantic.min.js",
          "https://unpkg.com/semantic-ui@2.4.0/dist/semantic.min.js",
        ]),
        loadScriptWithFallback([
          "https://cdn.jsdelivr.net/npm/vue@2.6.14/dist/vue.min.js",
          "https://unpkg.com/vue@2.6.14/dist/vue.min.js",
        ]),
      ]);

      if (disposed || !rootRef.current) return;
      rootRef.current.innerHTML = TEMPLATE;

      if (window.__nezhaVue?.$destroy) {
        window.__nezhaVue.$destroy();
        window.__nezhaVue = undefined;
      }

      const page = location.pathname === "/network" ? "network" : "home";
      const vm = new window.Vue({
        el: rootRef.current.firstElementChild,
        delimiters: ["@#", "#@"],
        data: {
          page,
          sitename: "Komari Monitor",
          me: "",
          isMobile: window.innerWidth <= 768,
          updateIntervalSec: 3,
          servers: [],
          groups: [],
          cache: [],
          chartDataList: [],
          activePopup: null,
          chartDom: null,
          myChart: null,
          miniCharts: {},
          ws: null,
          __interval: null,
          manualClose: false,
          selectedNetworkId: null,
          echartsLoading: null,
          bootstrapGetTimer: null,
          bootstrapGetCount: 0,
          gotFirstState: false,
          pendingRealtimePayload: null,
          initialLoading: true,
          nodesReady: false,
          realtimeReady: false,
          pingChartVisible: {},
        },
        created() {
          this.loadPublicConfig();
          fetch("/api/me")
            .then((r) => r.json())
            .then((x) => { this.me = x?.data?.username || x?.data?.name || ""; })
            .catch(() => {});
          this.connect();
          this.initNodes();
        },
        mounted() {
          setTimeout(() => {
            window.$(".ui.accordion").accordion({ exclusive: false });
            window.$(".ui.dropdown").dropdown();
            document.addEventListener("click", this.onGlobalClick, true);
            window.addEventListener("resize", this.onResize);
          }, 0);
        },
        beforeDestroy() {
          document.removeEventListener("click", this.onGlobalClick, true);
          window.removeEventListener("resize", this.onResize);
          if (this.__interval) clearInterval(this.__interval);
          if (this.bootstrapGetTimer) {
            clearInterval(this.bootstrapGetTimer);
            this.bootstrapGetTimer = null;
          }
          this.manualClose = true;
          if (this.ws) {
            try { this.ws.close(); } catch (_) {}
            this.ws = null;
          }
          Object.keys(this.miniCharts).forEach((id) => this.disposeMiniChart(id));
          if (this.myChart) this.myChart.dispose();
        },
        methods: {
          onResize() {
            this.isMobile = window.innerWidth <= 768;
          },
          finishInitialLoading() {
            if (!this.initialLoading) return;
            if (!this.nodesReady || !this.realtimeReady) return;
            this.initialLoading = false;
            this.$nextTick(() => {
              window.$(".ui.accordion").accordion({ exclusive: false });
            });
          },
          hasPingChart(id) {
            return this.pingChartVisible[id] === true;
          },
          buildServerFromNode(n, prev) {
            return {
              ID: n.uuid,
              Name: n.name,
              Tag: n.group || "",
              Weight: Number.isFinite(Number(n.weight)) ? Number(n.weight) : 0,
              Host: {
                Region: n.region || "",
                Platform: String(n.os || "").toLowerCase().split(" ")[0],
                OS: n.os || "",
                Virtualization: n.virtualization || "",
                Arch: n.arch || "",
                CPU: n.cpu_name || "",
                Cores: n.cpu_cores || 0,
                GPU: n.gpu_name || "",
                MemTotal: n.mem_total || 0,
                SwapTotal: n.swap_total || 0,
                DiskTotal: n.disk_total || 0,
              },
              State: prev?.State || {
                CPU: 0, MemUsed: 0, SwapUsed: 0, DiskUsed: 0,
                NetInSpeed: 0, NetOutSpeed: 0, NetInTransfer: 0, NetOutTransfer: 0,
                Load1: 0, Load5: 0, Load15: 0, TcpConnCount: 0, UdpConnCount: 0, Uptime: 0, ProcessCount: 0,
              },
              ExpiredAt: n.expired_at || "",
              Tags: this.parseTags(n.tags),
              LastActive: prev?.LastActive || new Date().toISOString(),
              live: prev?.live || false,
            };
          },
          applyNodeList(list) {
            const prevById = new Map(this.servers.map((s) => [s.ID, s]));
            this.servers = list.map((n) => this.buildServerFromNode(n, prevById.get(n.uuid)));
            this.group();
          },
          applyRealtimePayload(payload) {
            const online = payload?.data?.online || [];
            const states = payload?.data?.data || {};
            const now = Date.now();
            for (let i = 0; i < this.servers.length; i++) {
              const ns = this.servers[i];
              const st = states[ns.ID];
              const recent =
                !!st?.updated_at &&
                now - new Date(st.updated_at).getTime() < 20000;
              ns.live = online.includes(ns.ID) || recent || !!st;
              if (st) {
                ns.State.CPU = st.cpu?.usage || 0;
                ns.State.MemUsed = st.ram?.used || 0;
                ns.State.SwapUsed = st.swap?.used || 0;
                ns.State.DiskUsed = st.disk?.used || 0;
                ns.State.NetInSpeed = st.network?.down || 0;
                ns.State.NetOutSpeed = st.network?.up || 0;
                ns.State.NetInTransfer = st.network?.totalDown || 0;
                ns.State.NetOutTransfer = st.network?.totalUp || 0;
                ns.State.Load1 = st.load?.load1 || 0;
                ns.State.Load5 = st.load?.load5 || 0;
                ns.State.Load15 = st.load?.load15 || 0;
                ns.State.TcpConnCount = st.connections?.tcp || 0;
                ns.State.UdpConnCount = st.connections?.udp || 0;
                ns.State.Uptime = st.uptime || 0;
                ns.State.ProcessCount = st.process || 0;
                ns.LastActive = st.updated_at || new Date().toISOString();
              }
            }
            this.group();
            if (this.page === "network") {
              const liveServers = this.getLiveServers();
              if (liveServers.length === 0) {
                if (this.myChart) this.myChart.clear();
                this.selectedNetworkId = null;
              } else if (!this.selectedNetworkId || !liveServers.some((s) => s.ID === this.selectedNetworkId)) {
                this.redirectNetwork(liveServers[0].ID);
              }
            }
            this.realtimeReady = true;
            this.finishInitialLoading();
          },
          async initNodes() {
            try {
              const cachedRaw = sessionStorage.getItem(NODES_CACHE_KEY);
              if (cachedRaw) {
                const cached = JSON.parse(cachedRaw);
                const ts = Number(cached?.ts || 0);
                const data = Array.isArray(cached?.data) ? cached.data : [];
                if (Date.now() - ts < NODES_CACHE_TTL_MS && data.length > 0) {
                  this.applyNodeList(data);
                  this.nodesReady = true;
                  if (this.pendingRealtimePayload) {
                    this.applyRealtimePayload(this.pendingRealtimePayload);
                    this.pendingRealtimePayload = null;
                  } else {
                    this.finishInitialLoading();
                  }
                }
              }
            } catch (_) {}

            const raw = await fetch("/api/nodes").then((r) => r.json()).catch(() => []);
            const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : []);
            if (list.length > 0) {
              this.applyNodeList(list);
              try {
                sessionStorage.setItem(NODES_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: list }));
              } catch (_) {}
            }
            this.nodesReady = true;
            if (this.pendingRealtimePayload) {
              this.applyRealtimePayload(this.pendingRealtimePayload);
              this.pendingRealtimePayload = null;
            } else {
              this.finishInitialLoading();
            }
          },
          connect() {
            const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
            this.manualClose = false;
            this.gotFirstState = false;
            this.bootstrapGetCount = 0;
            if (this.ws) {
              try { this.ws.close(); } catch (_) {}
            }
            if (this.__interval) {
              clearInterval(this.__interval);
              this.__interval = null;
            }
            if (this.bootstrapGetTimer) {
              clearInterval(this.bootstrapGetTimer);
              this.bootstrapGetTimer = null;
            }
            const ws = new WebSocket(`${wsProtocol}://${window.location.host}/api/clients`);
            this.ws = ws;
            ws.onopen = () => {
              ws.send("get");
              this.startBootstrapGet();
              this.resetPollTimer();
            };
            ws.onmessage = (evt) => {
              this.gotFirstState = true;
              if (this.bootstrapGetTimer) {
                clearInterval(this.bootstrapGetTimer);
                this.bootstrapGetTimer = null;
              }
              let payload = {};
              try {
                payload = JSON.parse(evt.data || "{}");
              } catch (_) {
                return;
              }
              this.pendingRealtimePayload = payload;
              if (!this.servers.length) return;
              this.applyRealtimePayload(payload);
            };
            ws.onclose = () => {
              if (this.__interval) clearInterval(this.__interval);
              this.__interval = null;
              if (this.bootstrapGetTimer) {
                clearInterval(this.bootstrapGetTimer);
                this.bootstrapGetTimer = null;
              }
              if (this.manualClose) return;
              setTimeout(() => this.connect(), 3000);
            };
            ws.onerror = () => ws.close();
          },
          async loadPublicConfig() {
            return fetch("/api/public")
              .then((r) => r.json())
              .then((x) => {
                this.sitename = x?.data?.sitename || "Komari Monitor";
                const sec = Number(x?.data?.theme_settings?.dataUpdateInterval);
                this.updateIntervalSec = Number.isFinite(sec) && sec > 0 ? sec : 3;
                this.resetPollTimer();
              })
              .catch(() => {});
          },
          resetPollTimer() {
            if (this.__interval) clearInterval(this.__interval);
            if (!this.ws || this.ws.readyState !== 1) return;
            const ms = Math.max(1, Number(this.updateIntervalSec || 3)) * 1000;
            this.__interval = setInterval(() => {
              if (this.ws && this.ws.readyState === 1) this.ws.send("get");
            }, ms);
          },
          startBootstrapGet() {
            if (this.bootstrapGetTimer) clearInterval(this.bootstrapGetTimer);
            this.bootstrapGetTimer = setInterval(() => {
              if (!this.ws || this.ws.readyState !== 1) return;
              if (this.gotFirstState || this.bootstrapGetCount >= 40) {
                clearInterval(this.bootstrapGetTimer);
                this.bootstrapGetTimer = null;
                return;
              }
              this.bootstrapGetCount += 1;
              this.ws.send("get");
            }, 300);
          },
          onGlobalClick(e) {
            if (!this.activePopup) return;
            const popup = document.getElementById(`popup-${this.activePopup}`);
            const info = document.getElementById(`info-${this.activePopup}`);
            const t = e.target;
            if (popup && info && !popup.contains(t) && !info.contains(t)) this.activePopup = null;
          },
          async redirectNetwork(id) {
            this.selectedNetworkId = id;
            const data = await fetch(`/api/records/ping?uuid=${id}&hours=24`).then((r) => r.json()).catch(() => ({ data: { records: [], tasks: [] } }));
            await this.parseMonitorInfo(data, id);
          },
          async parseMonitorInfo(raw, uuid) {
            await this.ensureEcharts();
            const records = raw?.data?.records || [];
            const tasks = raw?.data?.tasks || [];
            const grouped = {};
            records.forEach((r) => { if (!grouped[r.task_id]) grouped[r.task_id] = []; grouped[r.task_id].push(r); });
            const tSeries = [];
            const tLegendData = [];
            Object.keys(grouped).forEach((k, i) => {
              const list = grouped[k].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
              const task = tasks.find((x) => x.id === Number(k));
              const lc = ["#5470c6", "#91cc75", "#fac858", "#ee6666", "#73c0de", "#3ba272", "#fc8452", "#9a60b4", "#ea7ccc"][i % 9];
              const rgbaMarker = `rgba(${parseInt(lc.slice(1,3),16)},${parseInt(lc.slice(3,5),16)},${parseInt(lc.slice(5,7),16)},0.5)`;
              const rgbaBar = `rgba(${parseInt(lc.slice(1,3),16)},${parseInt(lc.slice(3,5),16)},${parseInt(lc.slice(5,7),16)},0.35)`;
              let loss = 0;
              const dataArr = [];
              const datal = [];
              list.forEach((x) => {
                const v = Math.round(x.value);
                if (v > 0 && v < 300) dataArr.push([x.time, v]);
                else {
                  loss += 1;
                  datal.push({ xAxis: x.time, label: { show: false }, emphasis: { disabled: true }, lineStyle: { type: "solid", color: rgbaBar } });
                }
              });
              const lossRate = ((loss / Math.max(list.length, 1)) * 100).toFixed(1);
              const legendName = `${task?.name || `Task-${k}`} ${lossRate}%`;
              tLegendData.push(legendName);
              tSeries.push({
                name: legendName,
                type: "line",
                smooth: true,
                symbol: "none",
                data: dataArr,
                markLine: { symbol: "none", symbolSize: 0, data: lossRate > 99 ? [] : datal },
                markPoint: { data: [
                  { type: "max", symbol: "pin", name: "Max", itemStyle: { color: rgbaMarker }, symbolSize: 30, label: { fontSize: 8 } },
                  { type: "min", symbol: "pin", name: "Min", itemStyle: { color: rgbaMarker }, symbolSize: 30, label: { fontSize: 8, offset: [0, 7.5] }, symbolRotate: 180 },
                ] },
              });
            });

            if (!this.myChart) this.myChart = window.echarts.init(this.$refs.chartDom, document.documentElement.getAttribute("nz-theme") === "dark" ? "dark" : "");
            const maxLegendsPerRowMobile = Number(localStorage.getItem("maxLegendsPerRowMobile") || 2);
            const maxLegendsPerRowPc = Number(localStorage.getItem("maxLegendsPerRowPc") || 6);
            const autoIncrement = Math.floor((Math.max(tLegendData.length, 1) - 1) / (this.isMobile ? maxLegendsPerRowMobile : maxLegendsPerRowPc)) * (this.isMobile ? 28 : 34);
            const height = 520 + autoIncrement;
            const gridTop = 60 + autoIncrement;
            this.myChart.resize({ width: "auto", height });
            this.myChart.clear();
            this.myChart.setOption({
              tooltip: {
                trigger: "axis",
                position: function(pt){ return [pt[0], "10%"]; },
                formatter: function(params){
                  let result = params[0].axisValueLabel + "<br />";
                  params.forEach((item)=>{ result += item.marker + item.seriesName + ": " + Number(item.value[1]).toFixed(2) + " ms<br />"; });
                  return result;
                },
                confine: true,
                transitionDuration: 0,
              },
              legend: { top: "5%", data: tLegendData, textStyle: { fontSize: 14 } },
              grid: { left: this.isMobile ? "8%" : "3.8%", right: this.isMobile ? "8%" : "3.8%", top: gridTop },
              dataZoom: [{ type: "slider", start: 0, end: 100 }],
              xAxis: { type: "time", boundaryGap: false },
              yAxis: { type: "value", boundaryGap: false },
              series: tSeries,
            });
          },
          async togglePopup(event, id) {
            const prev = this.activePopup;
            this.activePopup = this.activePopup === id ? null : id;
            if (!this.activePopup) {
              this.disposeMiniChart(id);
              return;
            }
            if (prev && prev !== id) this.disposeMiniChart(prev);
            const raw = await fetch(`/api/records/ping?uuid=${id}&hours=24`).then((r) => r.json()).catch(() => ({ data: { records: [], tasks: [] } }));
            const records = raw?.data?.records || [];
            const tasks = raw?.data?.tasks || [];
            const hasTask = Array.isArray(tasks) && tasks.length > 0;
            this.$set(this.pingChartVisible, id, hasTask);
            if (!hasTask) {
              this.disposeMiniChart(id);
              return;
            }
            await this.ensureEcharts();
            const grouped = {};
            records.forEach((r) => { if (!grouped[r.task_id]) grouped[r.task_id] = []; grouped[r.task_id].push(r); });
            const series = [];
            Object.keys(grouped).forEach((k) => {
              const list = grouped[k].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
              const dataArr = list.filter((x) => x.value > 0 && x.value < 300).map((x) => [x.time, Math.round(x.value)]);
              const task = tasks.find((x) => x.id === Number(k));
              const name = `${task?.name || `Task-${k}`}`;
              series.push({ name, type: "line", smooth: true, symbol: "none", data: dataArr, connectNulls: true });
            });
            this.$nextTick(() => {
              const domArr = this.$refs[`chart${id}`];
              const dom = Array.isArray(domArr) ? domArr[0] : domArr;
              if (!dom) return;
              this.disposeMiniChart(id);
              const c = window.echarts.init(dom, document.documentElement.getAttribute("nz-theme") === "dark" ? "dark" : "", { renderer: "canvas", useDirtyRect: false, height: 130 });
              this.miniCharts[id] = c;
              c.setOption({
                animation: false,
                tooltip: { show: true, trigger: "axis", confine: true },
                legend: { show: false },
                xAxis: { type: "time", axisLabel: { show: false } },
                yAxis: { type: "value", min: 0, max: 300, splitNumber: 3 },
                dataZoom: [{ show: false, type: "inside", start: 0, end: 100 }],
                series,
                grid: { top: 8, bottom: 24, left: 28, right: 12 },
              });
            });
          },
          isActive(id) { return this.activePopup === id; },
          closePopup(id) { this.activePopup = null; this.disposeMiniChart(id); },
          disposeMiniChart(id) {
            const c = this.miniCharts[id];
            if (c && !c.isDisposed()) c.dispose();
            delete this.miniCharts[id];
          },
          async ensureEcharts() {
            if (window.echarts) return;
            if (this.echartsLoading) return this.echartsLoading;
            this.echartsLoading = loadScriptWithFallback([
              "https://cdn.jsdelivr.net/npm/echarts@5.5.0/dist/echarts.min.js",
              "https://unpkg.com/echarts@5.5.0/dist/echarts.min.js",
            ])
              .finally(() => {
                this.echartsLoading = null;
              });
            return this.echartsLoading;
          },
          toFixed2(f) { return Number(f || 0).toFixed(2); },
          normalizeTagText(tag) {
            return String(tag || "").replace(/\s+/g, " ").trim();
          },
          isSupportedTagColor(color) {
            return [
              "ruby", "gray", "gold", "bronze", "brown", "yellow", "amber", "orange",
              "tomato", "red", "crimson", "pink", "plum", "purple", "violet", "iris",
              "indigo", "blue", "cyan", "teal", "jade", "green", "grass", "lime",
              "mint", "sky",
            ].includes(String(color || "").toLowerCase());
          },
          parseTagWithColor(tag) {
            const raw = this.normalizeTagText(tag);
            if (!raw) return null;
            const m = raw.match(/<([A-Za-z]+)>$/);
            if (!m) return { text: raw, color: "" };
            const color = String(m[1] || "").toLowerCase();
            const text = this.normalizeTagText(raw.replace(/<([A-Za-z]+)>$/, ""));
            if (!text) return null;
            if (this.isSupportedTagColor(color)) return { text, color };
            return { text: raw, color: "" };
          },
          parseTags(tags) {
            return String(tags || "")
              .split(/[;,；，]/)
              .map((x) => this.parseTagWithColor(x))
              .filter((x) => !!x);
          },
          getTagText(tag) {
            if (tag && typeof tag === "object") return this.normalizeTagText(tag.text);
            return this.normalizeTagText(tag);
          },
          getTagTitle(tag) {
            return this.getTagText(tag);
          },
          getTagColorName(tag) {
            if (!tag || typeof tag !== "object") return "";
            const color = String(tag.color || "").toLowerCase();
            return this.isSupportedTagColor(color) ? color : "";
          },
          getTagHue(color) {
            const map = {
              ruby: 350, gray: 220, gold: 45, bronze: 30, brown: 24, yellow: 54, amber: 40, orange: 28,
              tomato: 14, red: 2, crimson: 344, pink: 330, plum: 300, purple: 282, violet: 264, iris: 246,
              indigo: 232, blue: 210, cyan: 195, teal: 176, jade: 162, green: 146, grass: 118, lime: 94,
              mint: 168, sky: 202,
            };
            const c = String(color || "").toLowerCase();
            return Number.isFinite(map[c]) ? map[c] : null;
          },
          getTagColorStyle(tag) {
            const color = this.getTagColorName(tag);
            if (!color) return {};
            const h = this.getTagHue(color);
            if (h === null) return {};
            const dark = document.documentElement.getAttribute("nz-theme") === "dark";
            if (color === "gray") {
              return dark
                ? { background: "#3b3f48", borderColor: "#666b77", color: "#e5e7eb" }
                : { background: "#f3f4f6", borderColor: "#d1d5db", color: "#4b5563" };
            }
            if (dark) {
              return {
                background: `hsl(${h} 42% 24%)`,
                borderColor: `hsl(${h} 36% 44%)`,
                color: `hsl(${h} 88% 90%)`,
              };
            }
            return {
              background: `hsl(${h} 92% 95%)`,
              borderColor: `hsl(${h} 70% 80%)`,
              color: `hsl(${h} 62% 30%)`,
            };
          },
          getDisplayTags(tags) {
            const arr = Array.isArray(tags) ? tags : [];
            return arr;
          },
          formatTagText(tag) {
            const t = this.getTagText(tag);
            if (!t) return "";
            const m = t.match(/^([^A-Za-z0-9\u4e00-\u9fa5]+)(.*)$/);
            if (!m) {
              if (t.length <= 14) return t;
              return t.slice(0, Math.ceil(t.length / 2));
            }
            const symbolPrefix = m[1] || "";
            const body = m[2] || "";
            if (!body) return symbolPrefix;
            if (body.length <= 14) return symbolPrefix + body;
            return symbolPrefix + body.slice(0, Math.ceil(body.length / 2));
          },
          getTagToneClass(tag, idx) {
            const color = this.getTagColorName(tag);
            if (color) return "";
            const t = this.getTagText(tag);
            if (!t) return "tag-tone-0";
            if (/^[^A-Za-z0-9\u4e00-\u9fa5]+$/.test(t)) return "tag-tone-symbol";
            let hash = 0;
            for (let i = 0; i < t.length; i++) {
              hash = (hash * 31 + t.charCodeAt(i)) >>> 0;
            }
            const tone = (hash + Number(idx || 0)) % 6;
            return `tag-tone-${tone}`;
          },
          getExpireDisplay(expiredAt) {
            const text = this.formatExpiredAt(expiredAt);
            if (!text) return "";
            if (text === "长期") return "长期";
            return `到期 ${text}`;
          },
          formatExpiredAt(expiredAt) {
            const raw = String(expiredAt || "").trim();
            if (!raw || raw.startsWith("0001-01-01")) return "";
            if (
              raw.includes("2226-05-30") ||
              raw.includes("2226/05/30") ||
              raw.includes("2226/5/30") ||
              raw.includes("2226-5-30")
            ) {
              return "长期";
            }
            const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
            const dt = new Date(normalized);
            if (Number.isNaN(dt.getTime()) || dt.getFullYear() <= 1) {
              return raw.split(".")[0];
            }
            if (dt.getFullYear() === 2226 && dt.getMonth() === 4 && dt.getDate() === 30) {
              return "长期";
            }
            return dt.toLocaleDateString();
          },
          isWindowsPlatform(str) { return String(str || "").includes("Windows"); },
          getFontLogoClass(str) {
            const s = String(str || "").toLowerCase();
            const list = ["almalinux","alpine","aosc","apple","archlinux","archlabs","artix","budgie","centos","coreos","debian","deepin","devuan","docker","elementary","fedora","ferris","flathub","freebsd","gentoo","gnu-guix","illumos","kali-linux","linuxmint","mageia","mandriva","manjaro","nixos","openbsd","opensuse","pop-os","raspberry-pi","redhat","rocky-linux","sabayon","slackware","snappy","solus","tux","ubuntu","void","zorin"];
            if (list.indexOf(s) > -1) return s;
            if (s === "darwin") return "apple";
            if (["openwrt","linux","immortalwrt"].indexOf(s) > -1) return "tux";
            if (s === "amazon") return "redhat";
            if (s === "arch") return "archlinux";
            if (s.includes("opensuse")) return "opensuse";
            return "";
          },
          group() {
            const liveOnly = this.servers.filter((s) => s.live);
            this.groups = this.groupingData(liveOnly, "Tag");
            this.$nextTick(() => window.$(".ui.accordion").accordion({ exclusive: false }));
          },
          getLiveServers() {
            return this.servers.filter((s) => s.live);
          },
          groupingData(data, field) {
            const grouped = new Map();
            data.forEach((item) => {
              const key = item[field] ?? "";
              if (!grouped.has(key)) grouped.set(key, { [field]: key, data: [] });
              grouped.get(key).data.push(item);
            });
            const groups = Array.from(grouped.values());
            groups.forEach((g) => {
              g.data.sort((a, b) => (a.Weight ?? 0) - (b.Weight ?? 0) || String(a.Name).localeCompare(String(b.Name)));
            });
            return groups;
          },
          formatPercent(live, used, total) {
            const percent = live ? (parseInt(used / total * 100) || 0) : -1;
            if (!this.cache[percent]) {
              this.cache[percent] = { class: { ui: true, progress: true }, style: { "transition-duration": "300ms", "min-width": "unset", width: percent + "% !important" }, percent };
              if (percent < 0) { this.cache[percent].style["background-color"] = "slategray"; this.cache[percent].class.offline = true; if (!live) this.cache[percent].percent = 0; }
              else if (percent < 51) { this.cache[percent].style["background-color"] = "#0a94f2"; this.cache[percent].class.fine = true; }
              else if (percent < 81) { this.cache[percent].style["background-color"] = "orange"; this.cache[percent].class.warning = true; }
              else { this.cache[percent].style["background-color"] = "crimson"; this.cache[percent].class.error = true; }
            }
            return this.cache[percent];
          },
          secondToDate(s) { const d = Math.floor(s / 3600 / 24); if (d > 0) return d + "天"; const h = Math.floor(s / 3600 % 24); const m = Math.floor(s / 60 % 60); const sec = Math.floor(s % 60); return h + ":" + ("0" + m).slice(-2) + ":" + ("0" + sec).slice(-2); },
          readableBytes(bytes) { if (!bytes) return "0B"; const i = Math.floor(Math.log(bytes) / Math.log(1024)); return parseFloat((bytes / Math.pow(1024, i)).toFixed(2)) + ["B", "K", "M", "G", "T", "P", "E", "Z", "Y"][i]; },
          formatByteSize(bs) { const x = this.readableBytes(bs); return x !== "NaN undefined" ? x : "0B"; },
          getK2Gb(bs) { bs = bs / 1024 / 1024 / 1024; if (bs >= 1) return Math.ceil(bs.toFixed(2)) + "GB"; bs = bs * 1024; return Math.ceil(bs.toFixed(2)) + "MB"; },
        },
      });
      window.__nezhaVue = vm;
    };

    boot().catch(() => {});
    return () => {
      disposed = true;
      if (window.__nezhaVue?.$destroy) {
        window.__nezhaVue.$destroy();
        window.__nezhaVue = undefined;
      }
    };
  }, [location.pathname]);

  return <div ref={rootRef} />;
};

export default NezhaThemePage;


