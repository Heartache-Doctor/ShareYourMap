# ShareYourMap MVP / ShareYourMap 路线码

ShareYourMap 是一个本地优先的“旅游攻略路线码”MVP。攻略作者从真实百度地图搜索结果中选择中国大陆地点，调整顺序并生成可复制的路线码；读者打开分享链接或粘贴路线码后，还原地点顺序，并按相邻地点分段打开百度地图导航。

ShareYourMap is a local-first MVP for sharing travel routes as copyable route codes. Authors choose mainland China places from real Baidu Maps search results, order them, and generate a route code. Viewers open a shared link or paste the code to restore the ordered places and launch Baidu Maps navigation segment by segment.

第一版只支持中国大陆、百度地图和相邻地点分段导航。不包含账号、云端收藏、多设备同步、社区、支付、爬虫、浏览器插件、AI 自动提取地点、海外地图、多地图平台或移动端 App。

The first version only supports mainland China, Baidu Maps, and adjacent-place segment navigation. It does not include accounts, cloud route storage, multi-device sync, community features, payments, crawlers, browser extensions, AI place extraction, overseas maps, multiple map providers, or mobile apps.

## Source References / 开源来源与复用

ShareYourMap参考了 [`uiwjs/react-baidu-map`](https://github.com/uiwjs/react-baidu-map) 中 `APILoader`、`Map`、`Marker` 和百度服务类型边界的实现思路。

ShareYourMap references the `APILoader`, `Map`, `Marker`, and Baidu service boundary ideas of [`uiwjs/react-baidu-map`](https://github.com/uiwjs/react-baidu-map).

其他参考包括 [`react-bmapgl`](https://github.com/huiyan-fe/react-bmapgl) 的 `BMapGL.Autocomplete` 和 WebGL SDK 接入方式，以及 [`graphhopper-maps`](https://github.com/graphhopper/graphhopper-maps) 的路线点状态、增删改序和 API 分层思路。

Other references include [`react-bmapgl`](https://github.com/huiyan-fe/react-bmapgl) for `BMapGL.Autocomplete` and WebGL SDK loading, plus [`graphhopper-maps`](https://github.com/graphhopper/graphhopper-maps) for route-point state, ordering operations, and API layering.

## Requirements / 环境要求

- Node.js `>=18.18.0`
- npm
- Baidu Maps Web Service API AK / 百度地图开放平台 Web 服务 API AK
- (Optional) Baidu Maps JavaScript API AK / （可选）浏览器端百度地图 JavaScript API AK

## Setup / 安装与启动

Install dependencies / 安装依赖：

```bash
npm install
```

Create local config / 创建本地配置：

```bash
copy .env.example .env
```

Edit `.env` with your own values / 编辑 `.env`，填入你自己的值：

```txt
BAIDU_MAP_SERVER_AK=<your-baidu-web-service-ak>
BAIDU_MAP_BROWSER_AK=
PORT=5174
CORS_ORIGIN=http://localhost:5173
```

Run the Node proxy and static frontend / 启动 Node 代理和静态前端：

```bash
npm run dev
```

Open / 访问：

- Home / 首页：`http://localhost:5174/`
- Author / 作者端：`http://localhost:5174/author.html`
- Viewer / 查看端：`http://localhost:5174/viewer.html`
- Health check / 健康检查：`http://localhost:5174/api/health`
- Local usage events / 本地使用事件：`http://localhost:5174/api/usage/events?limit=100`

Static syntax check / 静态语法检查：

```bash
npm run build
```

Tests / 测试：

```bash
npm test
```

## User Flow / 用户流程

Author flow / 作者端：

1. Open `/author.html` / 打开 `/author.html`。
2. Enter a route title, search city, and route preference / 输入路线标题、当前搜索城市和路线偏好。
3. Search real Baidu Maps places through the local Node proxy / 通过本地 Node 代理搜索真实百度地图地点。
4. Select places from search results and complete place details / 从搜索结果中选择地点并补全详情。
5. Reorder places by drag-and-drop or move buttons / 拖拽或使用上移、下移按钮调整顺序。
6. Check place markers and order in the author preview / 在作者端预览中核对地点编号和分布。
7. Generate and copy the route code or share link / 生成并复制路线码或分享链接。

Viewer flow / 查看端：

1. Open `/viewer.html` or `/viewer.html?code=...` / 打开 `/viewer.html` 或作者分享链接。
2. Parse the URL route code or paste one manually / 自动解析 URL 路线码或手动粘贴解析。
3. Review the title, city, place count, and ordered places / 查看标题、城市、地点数量和顺序。
4. Open Baidu Maps for the current adjacent-place segment / 按当前游玩进度打开相邻地点分段导航。
5. Copy all place names when needed / 需要时复制全部地点名称。



## Baidu Maps Keys / 百度地图 AK 配置

本项目有两类 AK，二者用途不同。

This project uses two different Baidu Maps AK values for different purposes.

- `BAIDU_MAP_SERVER_AK`: Server-side Web Service API AK. It is read only by the Node proxy for place search, place detail, and Direction Lite route preview. / 服务端 Web 服务 API AK。只由 Node 代理读取，用于地点检索、地点详情和 Direction Lite 路线预览。
- `BAIDU_MAP_BROWSER_AK`: (Optional) public JavaScript API AK. It is exposed through `/config.js` and only loads author-side Baidu map tiles. / （可选）公开 JavaScript API AK。它会通过 `/config.js` 输出到浏览器，只用于作者端加载百度底图。

Required Baidu Maps capabilities / 需要开启的百度地图能力：

- Place search / 地点检索：`place/v2/search`
- Place detail / 地点详情：`place/v2/detail`
- Direction Lite route preview / 轻量级路线规划：`directionlite/v1/walking`, `directionlite/v1/driving`, `directionlite/v1/transit`
- Author-side map tiles / 作者端底图预览：`Baidu Maps JavaScript API WebGL`

非营利演示和商业使用边界请以百度地图开放平台最新条款、配额和计费规则为准。公网部署或商业化前，需要重新确认 AK 类型、白名单、服务开关、配额、计费和用户告知。

Non-profit demo and commercial-use boundaries depend on the latest Baidu Maps Platform terms, quota, and billing rules. Before public deployment or commercial use, re-check AK type, allowlists, enabled services, quota, billing, and user notices.

## API Surface / Node 代理接口

- `GET /api/health`
- `GET /api/places/search?city=北京&keyword=天安门&page=0&pageSize=10`
- `GET /api/places/:uid`
- `POST /api/routes/preview`
- `POST /api/usage/events`
- `GET /api/usage/events?limit=100`

API 层负责代理百度地图 Web 服务 API、标准化错误、过滤和标准化 DTO、避免服务端 AK 暴露到前端，并记录最小使用事件。

The API layer proxies Baidu Maps Web Service APIs, normalizes errors, filters and normalizes DTOs, prevents server-side AK exposure, and records minimal usage events.

## Route Code Schema / 路线码 Schema

Current version / 当前版本：`rc1`

Encoding / 编码方式：

1. Serialize the route object as JSON / 将路线对象序列化为 JSON。
2. Encode as UTF-8 / 使用 UTF-8 编码。
3. Output Base64URL text / 输出 Base64URL 文本。
4. Share links use the `code` query parameter / 分享链接使用 `code` 参数：`/viewer.html?code=...`。

Example / 示例：

```json
{
  "v": "rc1",
  "title": "Beijing hutong half-day route",
  "city": "Beijing",
  "preference": "walk",
  "places": [
    {
      "uid": "baidu-poi-uid",
      "name": "Place name",
      "address": "Display address",
      "province": "Beijing",
      "city": "Beijing",
      "area": "Dongcheng",
      "adcode": "110101",
      "tag": "Tourist attraction",
      "type": "scope type",
      "location": { "lng": 116.397, "lat": 39.908 },
      "naviLocation": { "lng": 116.397, "lat": 39.908 }
    }
  ]
}
```

Limits / 点位与长度限制：

- Minimum places / 最少地点数：2
- Maximum places / 最多地点数：15
- Share links longer than about 1800 characters should use the plain route code copy path / 分享链接超过约 1800 字符时，建议复制纯路线码。

## Privacy and Usage Data / 隐私与使用数据

第一版通过 `POST /api/usage/events` 记录最小用户研究事件，默认写入 `server/data/usage-events.jsonl`。

The first version records minimal user-research events through `POST /api/usage/events` and writes them to `server/data/usage-events.jsonl` by default.

Recorded examples / 记录示例：

- Page visits / 页面访问
- Place search counts and result counts / 地点搜索次数和结果数量
- Route-code generation, copy, parse, and failure counts / 路线码生成、复制、解析和失败次数
- Segment navigation clicks / 分段导航点击

公网部署前需要重新确认数据保留周期、访问权限、用户告知文案和删除机制。

Before public deployment, re-check retention period, access permissions, user-facing notices, and deletion mechanisms.

## Known Limits / 已知限制

- Mainland China and Baidu Maps only / 第一版只支持中国大陆城市和百度地图。
- No accounts, cloud storage, multi-device sync, or admin dashboard / 不提供账号、云端收藏、多设备同步或后台管理。
- Viewer page cannot edit routes / 查看端不能编辑路线。
- Real author-side map tiles require `BAIDU_MAP_BROWSER_AK` and working network access / 作者端真实底图依赖 `BAIDU_MAP_BROWSER_AK` 和可用网络。
- Real place search requires a valid `BAIDU_MAP_SERVER_AK` / 真实地点搜索依赖可用的 `BAIDU_MAP_SERVER_AK`。
- Share links may be long; long routes should use plain route-code copy / 分享链接可能较长，长路线建议复制纯路线码。

## Roadmap / 后续扩展

- Cloud short codes / 云端短码
- Multiple map providers / 多地图 provider 抽象
- Route-code compression or field pruning after user research / 用户研究后的路线码压缩或字段精简
- Lightweight deployment and data-retention policy / 轻量部署方案和数据保留策略
- Strategy-content place extraction as a separate future scope / 攻略内容地点提取作为独立后续范围

## License / 许可证

MIT License. See [LICENSE](LICENSE).
