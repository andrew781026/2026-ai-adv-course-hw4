# AI Code Review 報告（挑戰一）

> 派出 SubAgent：`security-reviewer`、`code-reviewer`（唯讀）、`test-runner`（haiku）
> 範圍：訂單、付款、運費、購物車與相關測試
> 檢查時測試狀態：`test:unit` 54 通過 / 1 略過、`test:integration` 10 通過（全綠，但掩蓋了下列問題）

## 問題總覽

| # | 嚴重度 | 範圍 | 位置 | 發現者 |
|---|---|---|---|---|
| 1 | 高 | 訂單查詢 | `src/routes/orderRoutes.js:351` `GET /api/orders/:id` | security-reviewer、code-reviewer |
| 2 | 高 | 付款狀態 | `src/services/paymentService.js:15` `isTradePaid` | code-reviewer、security-reviewer |
| 3 | 高 | 運費計算 | `src/utils/shipping.js:40` `qualifiesForFreeShipping` | 三者皆有 |
| 4 | 中 | 購物車數量 | `src/routes/cartRoutes.js:296-315` `PATCH /api/cart/:itemId` | security-reviewer、code-reviewer |
| 5 | 高 | 測試 | `tests/shipping.test.js:29` `it.skip(...)` | test-runner、code-reviewer |

---

### 1. 訂單詳情未檢查擁有者（IDOR）
- **位置**：`src/routes/orderRoutes.js:351`，`router.get('/:id')` 使用 `findOrderById(req.params.id)`（SQL 只有 `WHERE id = ?`）
- **問題**：同檔的 `/pay`、`/check-payment` 都用 `findOrderForUser`，只有訂單詳情漏掉 `user_id` 條件。
- **重現**：會員 B 以自己的 token 呼叫 `GET /api/orders/<會員 A 的訂單 id>` → 回 200，洩漏 A 的收件人姓名、Email、地址與品項。預期應回 404。
- **修正**：改用 `findOrderForUser(req.params.id, req.user.userId)`；補跨使用者查詢回 404 的測試。

### 2. 付款查詢結果缺少 CheckMacValue 時略過驗簽
- **位置**：`src/services/paymentService.js:15`，`if (tradeInfo.CheckMacValue && !verifyCheckMacValue(...))`
- **問題**：回應只要不帶 `CheckMacValue` 就不驗簽，仍可判定為已付款；且驗簽排在 `TradeStatus` 判斷之後。
- **重現**：綠界查詢回應 `TradeStatus=1&MerchantTradeNo=<正確>&TradeAmt=<正確>`（無 CheckMacValue）→ 訂單被標為 `paid`。預期應丟錯、回 500、維持 `pending`。
- **修正**：先驗簽，缺少或不符一律丟錯；在整合測試的偽造回應中補「無 CheckMacValue」案例。

### 3. 免運門檻邊界錯誤（`>` 應為 `>=`）
- **位置**：`src/utils/shipping.js:40`，`return subtotal > SHIPPING_RATES.FREE_SHIPPING_THRESHOLD;`
- **問題**：規格（docs/FEATURES.md、README）為「滿 1,500 元免基本運費」，實作用嚴格大於。
- **重現**：小計剛好 1,500 元宅配 → 實際收 120 元（超商 60 元），預期 0 元；多收的金額也會送到綠界。
- **修正**：改為 `>=`。

### 4. 購物車 PATCH 數量未驗證正整數
- **位置**：`src/routes/cartRoutes.js:296-315`，只做 `Number(quantity)` + `isNaN`
- **問題**：POST 用 `parsePositiveInteger`，PATCH 沒有；`0`、`-5`、`1.5`、`null`、`""`、`[]` 都可寫入。
- **重現**：`PATCH /api/cart/<id>` 送 `{ "quantity": -5 }` → 200，購物車總額變負；結帳時庫存檢查 `-5 > stock` 為 false 通過，扣庫存 `stock - (-5)` 反而灌高庫存。
- **修正**：改用 `parsePositiveInteger(quantity)`，不合法回 400 `VALIDATION_ERROR`；補 0、負數、小數的測試。

### 5. 1,500 元邊界測試被 `it.skip` 跳過
- **位置**：`tests/shipping.test.js:29`，`it.skip('商品小計 1,500 元時免基本運費', ...)`
- **問題**：唯一會抓到問題 3 的測試被跳過，使 CI 全綠卻未驗證規格。
- **修正**：移除 `.skip`，並與問題 3 一起修正。

---

## 其他觀察（非本次修正範圍）
- `src/routes/pageRoutes.js:61-72` `GET /ecpay/payment/:orderId` 未驗證擁有者（瀏覽器跳轉頁無法帶 JWT，屬原設計取捨，建議日後改用短效 token）。
- `verifyCheckMacValue` 未對雙方做 `toUpperCase()` 再比較。
- `ReturnURL` 指向的 `/ecpay/notify` 尚未實作，付款狀態只依賴主動查詢。
- `GET /api/orders` 尚無篩選與分頁 → 屬 Issue B 範圍。

---

## 修正結果
| # | 修正 | 新增／還原的測試 |
|---|---|---|
| 1 | `GET /:id` 改用 `findOrderForUser(id, userId)` | `tests/orders.test.js`：他人訂單回 404 |
| 2 | 已付款結果缺少 `CheckMacValue` 時丟出 mismatch | `tests/integration/order-checkout.integration.test.js`：無簽章的 paid 回應維持 pending |
| 3 | `qualifiesForFreeShipping` 改為 `>=` | — |
| 4 | PATCH 改用 `parsePositiveInteger`，不合法回 400 | `tests/cart.test.js`：0、-5、1.5、'3abc'、null、''、[] 皆回 400 且數量不變 |
| 5 | 移除 `it.skip` | `tests/shipping.test.js:29` 恢復執行 |

驗證：新測試在修正前的程式碼上全部失敗（unit 9 項、integration 1 項），修正後 `test:unit` 63/63、`test:integration` 10/10 通過。
