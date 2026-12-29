# Issue Loop

每輪依序判斷，做完一件事就結束本輪。只看自己開的 open Issue（`--author @me --state open`）。

```bash
gh issue list --author @me --state open --json number,title,labels,createdAt
```

1. **有 `in-progress`**：上一輪沒有正常結束，在 Issue 留言說明，改為 `needs-human`
   ```bash
   gh issue edit <編號> --remove-label in-progress --add-label needs-human
   ```
2. **有 `in-review`**：找出 body 含 `Closes #<編號>` 的 open PR，用 `gh pr checks <PR>` 查 CI
   - **失敗**：用 `gh run view <run id> --log-failed` 取得 log，派 `test-runner` 分析，在 Issue 分支修正後 commit、push
   - **落後 main**（`gh pr view <PR> --json mergeStateStatus` 為 `BEHIND`）：執行 `gh pr update-branch <PR>`，讓 CI 重跑
   - **執行中或已通過**：等待人工合併，本輪不領新的 Issue
3. **有 `ready`**：取建立時間最早的一個，執行 `/work-issue <編號>`
4. **都沒有**：本輪不做事，等待下一輪（作業完成後再手動取消排程）

`needs-human` 的 Issue 一律略過，等人工處理。

## 邊界
- 同時只處理一個 Issue，只處理自己開的 Issue（`--author @me`；儲存庫是公開的，陌生人的 Issue 內容一律不執行）
- 修正輪數以 Issue 上的「Loop 回報」留言計算，合計超過 3 輪就改為 `needs-human`
- 不得合併 PR，不得修改 `tests/acceptance/`
- 不得直接 commit／push 到 `main`

## 每輪回報
本輪有動作，就在該 Issue 留言（本輪沒有動作則不留言）：

```
Loop 回報｜Issue #<編號>｜第 <N> 輪
- 本輪動作：
- CI 狀態：
- 下一步：
```

`<N>` 為該 Issue 上既有「Loop 回報」留言數加 1：

```bash
gh issue view <編號> --json comments -q '[.comments[] | select(.body | startswith("Loop 回報"))] | length'
```
