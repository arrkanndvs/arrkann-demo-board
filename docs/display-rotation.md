# Board-first display rotation

The TV display starts with the Demo Board. It shows all paginated board pages,
then one active notice, then returns to the first board page. The next board pass
is followed by the next active notice in the existing order. After the last
notice, the notice order wraps. This applies to portrait and landscape layouts.

Existing durations are preserved: the first board page uses
`boardFirstPageSeconds`, other board pages use `boardOtherPageSeconds`, and each
notice uses its own `displaySeconds` or the default `noticeDisplaySeconds`.

With no active notices, the board pages rotate normally. With no demos, the
empty board remains visible between notices. Pagination or active-notice count
changes restart at the board while retaining the pending notice position. Manually selecting a notice returns to the board
before advancing to the following notice. Data polling and API behaviour are
unchanged; this rotation runs entirely in the browser.
