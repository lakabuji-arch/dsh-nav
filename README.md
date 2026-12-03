# dsh-nav

侧栏浏览列：工作区分组、会话行、全部工作区页。client 半注册 `sidebar.workspaces`（priority -1，替换内置浏览区）与 `shell.overlay`（全部工作区页），host 半只提供一个维护命令。

## 能力

- 分组默认展开；3 天窗口、最多 5 条；「展开其余 N」「收起」
- 会话三态：运行中（脉冲点）、待选择（方形点 + 徽标）、已完成未读（绿点）
- 空工作区可直接「＋ 在这里开始新会话」
- 删除工作区：可选「同时归档」或「同时删除日志（先归档，再进回收站）」
- 会话行悬停 `×`、归档区「删除」：归档后把**整个会话目录**移入系统回收站
- 全部工作区页底部「已归档会话」：可恢复、可删除

## 破坏性副作用

`nav-purge`（host 命令，由界面通过 `remote.commands.execute` 以 `/nav-purge <工作区路径 | @会话id>` 调用）会把命中的会话目录整体移入回收站。可从回收站还原，但不会退回到列表，除非重启 DSH。

## 测试

`1203-sidebar-collapse/tools/` 下：`test-nav.mjs`（渲染）、`test-actions.mjs`（动作）、`test-purge-handler.mjs`（真实临时目录）、`test-recycle.mjs`（回收站原语）。
