---
version: alpha
name: 記帳
description: 自用記帳 PWA。米色紙感底、大地色系、無襯線粗體數字；支出紅、收入藍。
colors:
  light:
    primary: "#39221e"
    on-primary: "#ffffff"
    page: "#f7f1e8"
    card: "#ffffff"
    ink: "#1c1b1a"
    body: "#4a4741"
    mute: "#6f6a63"
    pale: "#f0e6d6"
    line: "#efe7da"
    expense: "#b23a2e"
    income: "#2a62b8"
  dark:
    primary: "#ddaa61"
    on-primary: "#1c1b1a"
    page: "#19191c"
    card: "#26221f"
    ink: "#f3ece0"
    body: "#cfc6b8"
    mute: "#a39a8d"
    pale: "#3a2f27"
    line: "#332c26"
    expense: "#ff8a7a"
    income: "#8db6ff"
  chart:
    c1: "#af751b"
    c2: "#6b443d"
    c3: "#5c6f5d"
    c4: "#ddaa61"
    c5: "#849671"
    c6: "#b5654a"
    c7: "#8c7a5b"
    c8: "#3f5a6b"
    c9: "#c9a38a"
    c10: "#7a4e6b"
    c11: "#9aa5a0"
typography:
  amount-hero:
    fontFamily: Noto Sans TC
    fontSize: 40px
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: -1px
    fontFeature: '"tnum" 1, "lnum" 1'
  amount-entry:
    fontFamily: Noto Sans TC
    fontSize: 44px
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: -1px
    fontFeature: '"tnum" 1, "lnum" 1'
  amount-md:
    fontFamily: Noto Sans TC
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
    fontFeature: '"tnum" 1, "lnum" 1'
  title:
    fontFamily: Noto Sans TC
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
  body-md:
    fontFamily: Noto Sans TC
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Noto Sans TC
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: Noto Sans TC
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: 12px
  card: 24px
  pill: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  touch: 44px
motion:
  state-change:
    duration: 120ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    timingFunction: ease-in
components:
  page:
    backgroundColor: "{colors.light.page}"
    textColor: "{colors.light.ink}"
    typography: "{typography.body-md}"
  page-dark:
    backgroundColor: "{colors.dark.page}"
    textColor: "{colors.dark.ink}"
  card:
    backgroundColor: "{colors.light.card}"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  card-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.ink}"
  card-label:
    backgroundColor: "{colors.light.card}"
    textColor: "{colors.light.body}"
    typography: "{typography.label}"
  card-label-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.body}"
  card-caption:
    backgroundColor: "{colors.light.card}"
    textColor: "{colors.light.mute}"
    typography: "{typography.caption}"
  card-caption-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.mute}"
  page-caption:
    backgroundColor: "{colors.light.page}"
    textColor: "{colors.light.mute}"
    typography: "{typography.caption}"
  page-caption-dark:
    backgroundColor: "{colors.dark.page}"
    textColor: "{colors.dark.mute}"
  button-primary:
    backgroundColor: "{colors.light.primary}"
    textColor: "{colors.light.on-primary}"
    rounded: "{rounded.pill}"
    height: "{spacing.touch}"
  button-primary-dark:
    backgroundColor: "{colors.dark.primary}"
    textColor: "{colors.dark.on-primary}"
  segment-selected:
    backgroundColor: "{colors.light.ink}"
    textColor: "{colors.light.card}"
    rounded: "{rounded.pill}"
  chip:
    backgroundColor: "{colors.light.pale}"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.pill}"
  chip-dark:
    backgroundColor: "{colors.dark.pale}"
    textColor: "{colors.dark.ink}"
  amount-expense:
    backgroundColor: "{colors.light.card}"
    textColor: "{colors.light.expense}"
    typography: "{typography.amount-hero}"
  amount-expense-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.expense}"
  amount-income:
    backgroundColor: "{colors.light.card}"
    textColor: "{colors.light.income}"
    typography: "{typography.amount-md}"
  amount-income-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.income}"
  amount-entry:
    backgroundColor: "{colors.light.page}"
    textColor: "{colors.light.expense}"
    typography: "{typography.amount-entry}"
  screen-title:
    backgroundColor: "{colors.light.page}"
    textColor: "{colors.light.ink}"
    typography: "{typography.title}"
  divider:
    backgroundColor: "{colors.light.line}"
    height: 1px
  divider-dark:
    backgroundColor: "{colors.dark.line}"
    height: 1px
  chart-series:
    backgroundColor: "{colors.chart.c1}"
  chart-series-2:
    backgroundColor: "{colors.chart.c2}"
  chart-series-3:
    backgroundColor: "{colors.chart.c3}"
  chart-series-4:
    backgroundColor: "{colors.chart.c4}"
  chart-series-5:
    backgroundColor: "{colors.chart.c5}"
  chart-series-6:
    backgroundColor: "{colors.chart.c6}"
  chart-series-7:
    backgroundColor: "{colors.chart.c7}"
  chart-series-8:
    backgroundColor: "{colors.chart.c8}"
  chart-series-9:
    backgroundColor: "{colors.chart.c9}"
  chart-series-10:
    backgroundColor: "{colors.chart.c10}"
  chart-series-11:
    backgroundColor: "{colors.chart.c11}"
---

# 記帳

## Overview

單手操作的手機記帳工具。畫面安靜、像紙本手帳，數字是主角：金額用粗體、等寬數字，一眼掃得到。裝飾只留給分類圖示與圖表，其餘一律是米色底上的白色卡片。

## Colors

- 淺色：米色頁面底 `page`、白色卡片 `card`、近黑文字 `ink`；次要文字 `body`、說明文字 `mute`。
- 主要動作用深咖啡 `primary`。不用藍色當主色，避免和收入藍混淆。
- 語意色只有兩個：支出紅 `expense`、收入藍 `income`。沿用台灣記帳習慣，不拿來做其他用途。轉帳與結餘用 `ink`。
- 深色：近黑底配金色 `primary`，支出與收入改用提亮的版本。
- 圖表用 `chart.c1` 到 `chart.c11` 的大地色，依主分類排序輪流取用。
- 程式端對應成 `:root` 的 CSS 變數（`--page`、`--card`…），畫面只用變數，不寫死色碼。

## Typography

系統字 Noto Sans TC，不下載字型。金額一律 `font-variant-numeric: tabular-nums lining-nums`。

- `amount-hero`：首頁與帳戶頁最上方的大數字。
- `amount-entry`：記一筆的金額。
- `amount-md`：卡片內的次要金額與清單金額。
- `title`：頁面標題。`body-md`：清單與欄位。`label`：欄位名稱。`caption`：日期分組、說明。

## Layout

- 單欄，內容最寬 480px 置中，左右留 `lg`。
- 卡片之間 `md`，卡片內距 `xl`；清單型卡片內距縮為上下 `xs`。
- 可點的東西高度至少 `touch`。
- 主要動作（記一筆、儲存、數字鍵盤）固定在畫面下半部，底部導覽列五格。

## Elevation & Depth

不用陰影分層，靠底色差（米色頁面上的白卡片）。只有浮在內容上的「記一筆」按鈕與對話框有一層柔和陰影。

## Shapes

卡片 `card`（24px），按鈕、分段切換、標籤一律膠囊 `pill`，卡片內的小區塊與鍵盤按鍵 `sm`。圖示底是正圓。

## Motion & Micro-interaction

- `state-change`：按下、選中、切換分段。
- `surface-enter`／`surface-exit`：對話框與展開的子分類。
- 換頁不做轉場，記帳要快。
- `prefers-reduced-motion: reduce` 時全部關掉。

## Voice & Content Strategy

- 繁體中文、台灣用語。
- 用詞固定：「記一筆」「帳戶」「專案」「分類」「明細」「轉帳」「初始資產」「淨資產」。不混用「標籤」「科目」「錢包」。
- 金額格式 `$12,345`，千分位、不帶小數；支出清單寫 `-$899`、收入 `+$899`。
- 日期：清單 `11/29（日）`，欄位 `2026/11/29`，月份 `2026 年 11 月`。
- 按鈕用動詞（儲存、刪除、匯入、還原），不用「確定」。
- 不可復原的動作（刪除、合併、還原備份）要先說清楚會發生什麼再確認。
- 空狀態只寫一句下一步，例如「還沒有紀錄，按「記一筆」開始」。

## Components

- **button-primary**：一個畫面只有一個。
- **segment**：支出／收入／轉帳、月／年／自訂，選中是 `ink` 底。
- **category grid**：主分類四欄格子，選中加 `primary` 外框；子分類在下方 `pale` 底的區塊展開成 chip。
- **transaction row**：圓形圖示、分類名、帳戶與備註一行、右側金額。
- **keypad**：四欄，「儲存」佔兩列。
- **dialog**：新增與編輯帳戶、專案、分類，以及所有確認。

## Do's and Don'ts

- Do：金額用等寬數字並靠右對齊。
- Do：顏色、字級、圓角、間距都取自 token。
- Do：深淺色都要檢查對比。
- Don't：不要用紅、藍表示支出與收入以外的意思。
- Don't：不要在 `pale` 底上放 `mute` 文字（對比不足）。
- Don't：不要加陰影、漸層、裝飾線。
