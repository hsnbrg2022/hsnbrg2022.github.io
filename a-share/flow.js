// 5 日为参考图转录。其余周期仅为切换和排序演示，不连接行情或研判。
const fiveDays = [
  ["机器人概念",2.24,127.4], ["AI应用",5.12,120.8], ["人工智能",3.13,85.6],
  ["端侧AI",4.78,64.3], ["数字经济",2.50,63.3], ["算力",2.80,44.5],
  ["通信",0.83,43.6], ["PCB概念",2.60,40.8], ["消费电子",1.74,34.0], ["金融概念",2.78,28.7],
  ["半导体",-3.27,-183.2], ["通信设备",-1.12,-78.8], ["元件",-4.55,-71.9],
  ["芯片",1.43,-68.7], ["IT服务",0.17,-43.5], ["证券",-0.60,-32.7],
  ["华为概念",2.69,-24.2], ["自动化设备",0.27,-22.8], ["电网设备",-2.00,-18.5], ["贵金属",-3.49,-17.9]
];
function preview(days) {
  if (days === 5) return fiveDays;
  return fiveDays.map(([name,change,flow],i) => {
    const scale = Math.sqrt(days / 5);
    const wave = Math.sin(i * 7 + days);
    return [name, +(scale * (change + wave * 3)).toFixed(2),
      +(scale * flow * (1 + wave * .65)).toFixed(1)];
  });
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const sign = n => n > 0 ? "up" : n < 0 ? "down" : "";
const label = (n, percent) => (n > 0 ? "+" : "") + n.toFixed(percent ? 2 : 1) + (percent ? "%" : "亿");
function ranking(rows, key, direction, max) {
  const top = rows.filter(row => row[key] * direction > 0)
    .sort((a,b) => (b[key]-a[key])*direction).slice(0,10);
  const title = key === 2 ? ["主力净流入","主力净流出"] : ["涨幅","跌幅"];
  const group = element("div", sign(direction));
  const heading = element("h2","",title[direction > 0 ? 0 : 1]);
  heading.append(element("small","","TOP " + top.length));
  const list = element("ol","");
  for (const row of top) {
    const item = element("li","");
    const track = element("span","track");
    const bar = element("i","");
    bar.style.width = Math.abs(row[key]) / max * 100 + "%";
    track.append(bar);
    const other = key === 2 ? 1 : 2;
    item.append(element("span","name",row[0]),element("span",sign(row[other]),label(row[other],other===1)),
      track,element("strong",sign(row[key]),label(row[key],key===1)));
    list.append(item);
  }
  group.append(heading,list);
  return group;
}
function render() {
  const days = Number(document.querySelector('#period [aria-pressed=true]').value);
  const key = document.querySelector('#sort [aria-pressed=true]').value === "flow" ? 2 : 1;
  const rows = preview(days);
  const max = Math.max(...rows.map(r=>Math.abs(r[key])));
  document.querySelector("#description").textContent = (days === 5 ? "参考图示例" : "模拟数据")
    + " · " + (days === 1 ? "今日" : days + "日累计") + "涨跌幅与主力净额";
  document.querySelector("#rankings").replaceChildren(ranking(rows,key,1,max),ranking(rows,key,-1,max));
}
for (const group of document.querySelectorAll(".switch")) {
  const buttons = group.querySelectorAll("button");
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") === "true"));
    button.onclick = () => {
      for (const option of buttons) option.setAttribute("aria-pressed", String(option === button));
      render();
    };
  }
}
render();
