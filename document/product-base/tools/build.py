"""Rebuild only the offline product documentation from tracked source declarations."""
import csv
import json
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

root = Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip())
tools = Path(__file__).resolve().parent
docs = tools.parent
if root.name != "mall-swarm-app-h5" or docs != root / "document/product-base":
    raise SystemExit("请在商城基座根目录内生成资料")
with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "routes.json"
    subprocess.run(["node", "document/ui-atlas/build.mjs", str(out)], cwd=root, check=True)
    graph = json.loads(out.read_text())
if graph["problems"]:
    raise ValueError(graph["problems"])
pages = graph["pages"]
api = graph["mappings"]
by_route = {x["channel"] + ":" + x["path"]: x for x in pages}
channels = dict(mini="小程序", web="公开 H5", integrated="一体 H5", team="团队 H5", admin="管理后台")
graph["channels"] = channels
for key, x in api.items():
    if not (root / graph["java"] / (x["controller"] + ".java")).is_file():
        raise ValueError(key)
    # Keep identifiers and source pointers only. Never embed request values or settings.
    for field in ("input", "response", "summary"):
        x.pop(field, None)
for x in pages:
    for action in x["calls"]:
        if action["key"] not in api:
            raise ValueError(action)
        action.pop("fields", None)

# Only read SQL text. Infer references, not live schema or statement execution.
tables = {}
migrations = sorted((root / "document/db/migrations").glob("V*.sql"))
legacy = [root / "mall-distribution/document/sql/20260714_erp_integration_upgrade.sql",
          root / "document/sql/20260808_add_shop_service_addresses.sql"]
for file in [root / "mall-distribution/document/sql/distribution.sql", *legacy, *migrations]:
    for name in set(re.findall(r"\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(dms_\w+)", file.read_text(), re.I)):
        tables.setdefault(name, {"ddl": [], "refs": {}})["ddl"].append(str(file.relative_to(root)))
mappers = sorted((root / "mall-distribution/src/main/resources/mapper").rglob("*.xml"))
for file in mappers:
    xml = re.sub(r"<!--.*?-->", "", file.read_text(), flags=re.S)
    missing = set(re.findall(r"(?i)\b(?:from|into|update|join)\s+`?(dms_\w+)", xml)) - tables.keys()
    if missing:
        raise ValueError((file, missing))
    for op, method, block in re.findall(r'<(select|insert|update|delete|sql)\s[^>]*?\bid="([^"]+)"[^>]*>(.*?)</\1>', xml, re.S):
        for name in sorted(set(re.findall(r"\b(dms_\w+)\b", block)) & tables.keys()):
            tables[name]["refs"].setdefault(file.name, []).append(op + " · " + method)
# Annotated DAO statements can bypass XML (coupons and home templates, for example).
for file in sorted((root / graph["java"]).parent.joinpath("dao").rglob("*.java")):
    for number, line in enumerate(file.read_text().splitlines(), 1):
        for name in sorted(set(re.findall(r"\b(dms_\w+)\b", line)) & tables.keys()):
            tables[name]["refs"].setdefault(file.name, []).append(f"表名引用 · 第 {number} 行")
graph["tables"] = dict(sorted(tables.items()))
graph["permission"] = [row.strip("|").replace("`", "").split("|") for row in
                       (docs / "05-permissions.md").read_text().splitlines() if row.startswith("|`")]
if len(graph["permission"]) != 19 or any(len(x) != 3 for x in graph["permission"]):
    raise ValueError("复核 05 权限字典")
graph["roles"] = [row.strip("|").split("|")[:3] for row in
                  (docs / "05-permissions.md").read_text().split("## 2.")[1].split("## 3.")[0].splitlines()
                  if row.startswith("|") and not row.startswith(("|角色", "|-"))]
graph["editions"] = [[field.strip().replace(chr(96), "") for field in line.strip("|").split("|")]
                     for line in (docs / "07-editions.md").read_text().split("## 2.")[1].split("## 3.")[0].splitlines()
                     if line.startswith("| ") and not line.startswith("| 业务 ")]
if len(graph["editions"]) != 9 or len(graph["roles"]) != 13:
    raise ValueError("复核版本和角色表")
with (tools / "catalog.psv").open() as f:
    items = list(csv.DictReader(f, delimiter="|"))
ids = {x["id"] for x in items}
if len(ids) != len(items):
    raise ValueError("重复功能编号")
for x in items:
    if None in x or not all(x.values()):
        raise ValueError(x)
    # A source page can be reused by several builds. Keep distinct routes in the output.
    files = {by_route[k]["file"] for k in x.pop("views").split() if k != "-"}
    x["pages"] = [i for i, v in enumerate(pages) if v["file"] in files]
    x["related"] = x["related"].split()
    x["tables"] = ["dms_" + k for k in x["tables"].split() if k != "-"]
    if set(x["related"]) - ids or set(x["tables"]) - tables.keys():
        raise ValueError(x)
uncovered = set(range(len(pages))) - {j for x in items for j in x["pages"]}
if uncovered:
    raise ValueError(["页未入册", [pages[i]["file"] for i in uncovered]])
if tables.keys() - {t for x in items for t in x["tables"]}:
    raise ValueError("有表尚未归到业务条目")
graph["features"] = items
print("功能", len(items), Counter(x["state"] for x in items), "权限", len(graph["permission"]),
      "角色", len(graph["roles"]), "DDL", len(tables), "映射文件", len(mappers), "迁移",len(migrations))
print("关联建表",len({t for x in items for t in x["tables"]}),"未关联",tables.keys()-{t for x in items for t in x["tables"]})

def group_rows():
    for group in dict.fromkeys(x["group"] for x in items):
        yield group, [x for x in items if x["group"] == group]

def refs(x):
    return " · ".join(f"[{k}](#{k.lower()})" for k in x["related"])

lines = ["# 03 · 基座功能与改造清单", "",
         "由 [产品目录数据](tools/catalog.psv) 与源码生成。与 [交互地图](02-product-map.html) 共用编号，原始路由、调用点和表在地图内可追踪。每项以用户任务为单位，复用页面代表共用源文件，不代表所有构建都开放此动作。", "",
         "实现表示已有对应实现，风险表示存在特定版本差距或疑点，待验表示还欠特定环境或端到端证据，未开发指本基座不含该目标能力。各状态均不能代替当前版本的签收。规则和流程描述为业务核对口径，异常及验收是应验证的行为。建议列标明后续交付检查或待确认改造。", "",
         "|编号|能力|分类|现状|优先级|影响范围|", "|---|---|---|---|---|---|"]
for x in items:
    lines.append("|[{id}](#{id})|{name}|{kind}|{state}|{priority}|{impact}|".format(**x).replace("(#"+x["id"]+")","(#"+x["id"].lower()+")"))
for group, rows in group_rows():
    lines.extend(["", "## " + group])
    for x in rows:
        lines.extend(["", '<a id="'+x["id"].lower()+'"></a>', "", "### {id}　{name}".format(**x), "",
                      "- **适用**　{roles}。{kind} · {state}。".format(**x),
                      "- **主路径**　"+x["normal"], "- **异常与恢复**　"+x["exception"],
                      "- **规则**　"+x["rule"], "- **关联**　"+refs(x),
                      "- **验收**　"+x["accept"], "- **当前限制**　"+x["constraint"],
                      "- **建议**　{priority} · {proposal}。影响{impact}。".format(**x),
                      "- **数据核对**　"+("、".join("`"+t+"`" for t in x["tables"]) or "尚无业务表"),
                      "- **页面线索**　"+("、".join(channels[pages[i]["channel"]]+" `"+pages[i]["path"]+"`" for i in x["pages"]) or "规划项，无页面")])
(docs / "03-functions.md").write_text("\n".join(lines)+"\n")


accept = ["""# 11 · 产品测试与交付验收

**全表初始为待验。** 在项目私有空间复制后执行。基座的公开模板不填客户资料。每项都要按选定版本、构建、角色和有效开关组合复核。专属和储备行验范围边界。未购买的模块仍需验证关闭与越权，不能只勾“不适用”。

## 执行口径

1. 将基线提交、构建摘要、环境、迁移版本、配置版本、日期、执行人及适用范围固定在 [交付记录](12-versions.md)。仅在获准的隔离环境使用合成数据。真机、真实资金与客户环境须单独获得对应授权。
2. 准备访客、新老会员、两家商户及各自受限员工、平台仓库、售后、财务和只读岗。准备同一商品多规格、不同店铺商品、库存临界、含券两行订单、已部分退款及旧版本存量单。每次先登记原值，再核验界面、服务端拒绝或受理、持久化结果、异步终态及审计记录。
3. 对每行分别执行正常和异常路径。再按 [04](04-flows.md)、[05](05-permissions.md)、[07](07-editions.md) 中的分支、权限和版本差异补测。跨端共享页面仍分端验收。页面可见性、接口授权和对象归属分别断言。
4. 结论只用通过、失败、阻塞、未测、经确认不适用。记录实际值与脱敏证据索引。频道模拟不能代替真实渠道，静态核查不能代替运行验收。资金不守恒、越权、客户串库及核心流程中断必须阻止对应交付。修复后重跑失败分支和相邻模块。

|用例编号|构建与端|角色和数据条件|实际步骤及预期差异|结果|证据位置|复测人及日期|
|---|---|---|---|---|---|---|
|待填|待填|待填|待填|未测|待填|待填|

## 跨模块必跑场景

- [ ] T01　新建普通店与存量店分测邀请关闭、有默认、无码、两码竞争、过期及绑定后重访。核对前端开关、服务端归属和订单关系快照。强邀若未实现，不得按强邀交付。
- [ ] T02　访客加购两种规格，授权取消再继续，导入地址、领券、下单。核对金额、库存及交易编号。重复提交和弱网回查不多建单。
- [ ] T03　按已开通支付方式分别验证成功、取消、超时、重复通知、关闭后迟付。余额另测首设密码、错误、续付与流水，人工充值单独列账。
- [ ] T04　平台与两家店铺混合购买。一次支付按商户核订单，部分发货、剩余发货到确认收货、评价。按包裹数量核对，不假设具备逐 SKU 分箱。
- [ ] T05　未发货两件仅退一件，再发另一件。退货退款覆盖审核拒绝、补齐退货地址、寄回、商户收货和渠道结果。另走同规格换货。重复申请不能超退。
- [ ] T06　含券及运费的订单分次退完，复核尾差、余额、渠道、库存、货款、佣金冲回、对账和导出。核对跨日与查询失败后状态。
- [ ] T07　商户与平台各用最小权限，检查首次改密、员工管理、单笔发货、批量导入、售后处理、查款和其他店铺不可见。对异常拒绝记录具体步骤。
- [ ] T08　模块关闭前准备存量单。关闭后尝试深链、新购与新申请，另测旧单的支付、退款、履约、提现和会计记录。恢复开关不重复触发业务。
- [ ] T09　使用模拟的宽树、深链和异常关系验证邀请查询，记录 24000 名下级下的查询耗时分布、并发、内存、展开和翻页。阈值按目标环境预先确认。
- [ ] T10　按 [交付标准](10-delivery.md) 复核独立仓库、隔离配置、备份恢复、升级差异和回退。遗留配置、客户专属规则及数据不得带入其他项目。
"""]
for group, rows in group_rows():
    accept.extend(["## "+group, "", "|功能与角色|正常路径|异常分支|判定标准|", "|---|---|---|---|"])
    for x in rows:
        accept.append("|[{} {}](03-functions.md#{})<br>{}|{}|{}|{}|".format(
            x["id"], x["name"], x["id"].lower(), x["roles"], x["normal"], x["exception"], x["accept"]))
    accept.append("")
accept.extend(["## 页面逐项检查", "", "下列页面条件来自原页面图谱，按入口独立执行。登录提示按源码提取，鉴权以服务端和权限表为准。", ""])
for channel, title in channels.items():
    accept.extend(["### "+title,""])
    for i, x in enumerate(pages):
        if x["channel"] == channel:
            accept.append(f'- [ ] {x["title"]}　`{x["path"]}` · {x["guard"]}。{x["check"]}')
    accept.append("")
(docs / "11-acceptance.md").write_text("\n".join(accept))
# Convert the documented flowchart subset to a browsable graph without a network dependency.
graph["charts"] = []
node = r"(\w+)(?:\[([^\]]+)\]|\{([^}]+)\})?"
arrow = re.compile(node + r"(?: -->(?:\|([^|]*)\|)? | -\.([^.]+)\.-> )" + node)
for filename in ("01-prd.md", "04-flows.md", "05-permissions.md", "06-data.md"):
    md = (docs / filename).read_text()
    for match in re.finditer("```mermaid\n(.*?)```", md, re.S):
        title = md[:match.start()].split("## ")[-1].splitlines()[0]
        title = re.sub(r"^\d+\.?\s*", "", title)
        names, edges = {}, []
        for line in match[1].strip().splitlines()[1:]:
            m = arrow.fullmatch(line.strip())
            if not m:
                raise ValueError((filename, line))
            a, rect, choice, label, dotted, b, dst, fork = m.groups()
            for key, text in ((a, rect or choice), (b, dst or fork)):
                if text:
                    if names.get(key, text) != text:
                        raise ValueError((filename, key))
                    names[key] = text
            edges.append([a, label or dotted or "", b])
        if {k for a, _, b in edges for k in [a, b]} - names.keys():
            raise ValueError(title)
        graph["charts"].append(dict(title=title, names=names, edges=edges, source=filename))
if len(graph["charts"]) != 9:
    raise ValueError("复核交互流程和功能对应关系")
template = (tools / "map.html").read_text()
if template.count("/*GRAPH*/null") != 1:
    raise ValueError("地图数据占位符不正确")
payload = json.dumps(graph, separators=(",", ":"), ensure_ascii=False).replace("<", "\\u003c")
(docs / "02-product-map.html").write_text(template.replace("/*GRAPH*/null", payload))
