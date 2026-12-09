import { makeRecipe } from 'ohm-js';
const result = makeRecipe([
	'grammar',
	{
		source:
			'Pizca {\n  // ── Where a text starts ────────────────────────────────────────────────────────────────────\n\n  // `rule once: true do … end`: its keys (once, template, understood, why_not), then its steps.\n  Rule = sep* rule_ RuleKeys Block sep*\n  RuleKeys = (NonemptyListOf<BareArg_key, argSep> ","?)?\n\n  // `now understood: "…", why_not: "…" do … end`.\n  Order = sep* now_ NowKey* Block sep*\n  NowKey = label str ","?\n\n  // What an `expand` writes when it is reached: statements alone.\n  Steps = Body\n\n  // What goes inside `"…#{…}…"`.\n  ExprOnly = Expr\n\n  // ── Statements ─────────────────────────────────────────────────────────────────────────────\n\n  Block = do_ Body end_  -- do\n        | "{" Body "}"   -- brace\n\n  Body = sep* ListOf<Stmt, Seps> sep*\n\n  Seps = sep+\n\n  Stmt = On\n       | If\n       | Unless\n       | Begin\n       | Supervised\n       | For\n       | Modified\n       | Return\n       | Retry\n       | Assign\n       | Command\n       | ExprStmt\n\n  // `return "No hay citas" if citas.empty?`, `notify "…" unless x` (#743): an `if` of one step.\n  Modified = (Return | Assign | Command | ExprStmt) (if_ | unless_) Expr\n\n  // `unless c … else … end` (#743): an `if not c`.\n  Unless = unless_ Expr then_? Body (else_ Body)? end_\n\n  // `on place("casa", moment: :arrive)`, or without brackets.\n  On = on_ (Call | Command)\n\n  // `if c and d, said: "…" … elsif … else … end`, or with braces. `said:` is a rule\'s.\n  If = if_ IfRest\n  IfRest = Expr Said? "{" Body "}" BraceTail?  -- brace\n         | Expr Said? then_? Body EndTail       -- end\n  BraceTail = elsif_ IfRest                     -- elsif\n            | else_ Said? "{" Body "}"          -- else\n  EndTail = elsif_ IfRest                       -- elsif\n          | Else? end_                          -- end\n  Else = else_ Said? Body\n  Said = "," label str\n\n  // `begin said: "…" … rescue :offline, on_failure: :continue  retry 2, wait: 10 … end`.\n  // Its `rescue` is checked after: a rule needs one, an order has no `begin`.\n  Begin = begin_ BeginSaid? Body Rescue? end_\n  BeginSaid = label str\n  Rescue = rescue_ BareArgs Body\n\n  // `retry 2, wait: 10`: first in a `rescue` (the check says so elsewhere).\n  Retry = retry_ BareArgs\n\n  Supervised = supervised_ Block\n\n  // `for c in citas do … end`.\n  For = for_ ident in_ Expr do_? Body end_\n\n  Return = return_ Expr\n\n  // `x = …`, `c.reminder = …`; `x = ask "…", as: :yes_no` too.\n  Assign = Postfix assign (BareCall | Expr)\n\n  // `notify "Hecho", to: :home`, `music_home`: a name and its arguments to the end of the line.\n  Command = ident ~"(" ~"." BareArgs ~goesOn\n  BareCall = ident ~"(" ~"." ~"-" NonemptyListOf<BareArg, argSep> ","? ~goesOn\n\n  ExprStmt = Expr\n\n  // Arguments without brackets: the comma may be left out before a `key:`.\n  BareArgs = (~"-" NonemptyListOf<BareArg, argSep> ","?)?\n  BareArg = label Expr  -- key\n          | Expr        -- value\n  argSep = ","\n         | &label\n\n  // ── Expressions, from the loosest ──────────────────────────────────────────────────────────\n\n  // `a ? b : c` (#743), as an `if` that gives a value.\n  Expr = Or ("?" Expr ":" Expr)?\n  Or = And (orOp And)*\n  And = Not (and_ Not)*\n  Not = not_ Not  -- not\n      | Compare\n  Compare = Sum (compareOp Sum)?\n  Sum = Product (sumOp Product)*\n  Product = Unary (productOp Unary)*\n  // `-n` (#744), as in `sort_by { |_, n| -n }`: read as `-1 * n`.\n  Unary = "-" ~digit Postfix  -- neg\n        | Postfix\n\n  // `.field`, `.method(…)`, `.method { |x| … }`; `do |x| … end` only after `each`; `x[…]`\n  // (#744): a hash\'s value by its key, a list\'s item by its place.\n  Postfix = Primary PostOp*\n  PostOp = "." each_ CallArgs? (BraceBlock | DoBlock)  -- each\n         | "." name CallArgs? BraceBlock?               -- dot\n         | "&." name CallArgs? BraceBlock?              -- safe\n         | "[" nl* Expr nl* "]"                         -- index\n\n  BraceBlock = "{" BlockParam? Body "}"\n  DoBlock = do_ BlockParam? Body end_\n  // `|x|`, or `|k, v|` over a hash\'s pairs (#744).\n  BlockParam = "|" ident ("," ident)? "|"\n\n  Primary = "(" Expr ")"  -- paren\n          | List\n          | Hash\n          | If\n          | number\n          | symbol\n          | str\n          | true_\n          | false_\n          | nil_\n          | dateToday\n          | timeNow\n          | Call\n          | ident\n\n  Call = ident CallArgs\n\n  // Inside brackets, lines do not matter; a comma may close the list.\n  CallArgs = "(" nl* ListOf<Arg, callSep> (nl* ",")? nl* ")"\n  callSep = (nl | space)* ("," | &label) (nl | space)*\n  // `map(&:title)` (#744): Ruby\'s `{ |x| x.title }`.\n  Arg = label nl* Expr  -- key\n      | "&" symbol      -- pass\n      | Expr            -- value\n\n  List = "[" nl* ListOf<Expr, listSep> (nl* ",")? nl* "]"\n  listSep = (nl | space)* "," (nl | space)*\n\n  Hash = "{" nl* ListOf<Pair, callSep> (nl* ",")? nl* "}"\n  Pair = label nl* Expr\n\n  // ── Tokens ─────────────────────────────────────────────────────────────────────────────────\n\n  space := " " | "\\t" | "\\r" | comment\n  comment = "#" (~"\\n" any)*\n  nl = "\\n"\n  sep = "\\n" | ";"\n\n  // A statement that goes on (`x.y`, `x + 1`): not a command. Said as «not», so what it would\n  // have expected is not among what an error says was expected.\n  goesOn = (" " | "\\t" | "\\r" | comment)* ~(sep | "}" | end_ | else_ | elsif_ | rescue_ | if_ | unless_ | end) any\n\n  idStart = "a".."z" | "_"\n  idChar = "a".."z" | "0".."9" | "_" | "?"\n  // `empty?`, as Ruby names what asks yes or no.\n  name (a name) = idStart ("a".."z" | "0".."9" | "_")* "?"?\n  ident (a name) = ~keyword name ~(":" ~":")\n  // `key:`, not `key ::x`.\n  label (a `key:`) = name ":" ~":"\n  symbol (a :symbol) = ":" idStart ("a".."z" | "0".."9" | "_")*\n  number (a number) = "-"? digit+ ("." digit+)?\n\n  str (a quoted string) = dq | sq\n  dq = "\\"" dqChar* "\\""\n  dqChar = interp | escape | ~("\\"" | "\\n") any\n  // `#{…}`, kept as written: an order reads it as an expression after.\n  interp = "#{" interpChar* "}"\n  interpChar = "{" interpChar* "}"  -- nested\n             | "\\"" (~("\\"" | "\\n") any)* "\\""  -- dq\n             | "\'" (~("\'" | "\\n") any)* "\'"  -- sq\n             | ~("}" | "\\n") any  -- char\n  sq = "\'" sqChar* "\'"\n  sqChar = escape | ~("\'" | "\\n") any\n  escape = "\\\\" ~"\\n" any\n\n  // Ruby\'s `Date.today`: the same as `today` (with `Time`, the only capitals Pizca reads); Rails\'\n  // `Date.tomorrow` and `Date.yesterday`, `today.tomorrow` and `today.yesterday` (#742).\n  dateToday = "Date." ("today" | "tomorrow" | "yesterday") ~idChar\n  // Rails\' `Time.current` (or Ruby\'s `Time.now`): the moment the order runs (#742).\n  timeNow = ("Time.current" | "Time.now") ~idChar\n\n  assign = "=" ~"="\n  orOp = or_ | "||"\n  compareOp = "==" | "!=" | "<=" | ">=" | "<" | ">"\n  sumOp = "+" | "-"\n  productOp = "*" | "/" | "%"\n\n  keyword = rule_ | now_ | on_ | if_ | elsif_ | else_ | end_ | do_ | then_ | not_ | and_ | or_\n          | supervised_ | return_ | true_ | false_ | nil_ | for_ | in_ | begin_ | rescue_ | retry_\n          | unless_\n  rule_ = "rule" ~idChar\n  now_ = "now" ~idChar\n  on_ = "on" ~idChar\n  if_ = "if" ~idChar\n  unless_ = "unless" ~idChar\n  elsif_ = "elsif" ~idChar\n  else_ = "else" ~idChar\n  end_ = "end" ~idChar\n  do_ = "do" ~idChar\n  then_ = "then" ~idChar\n  not_ = "not" ~idChar\n  and_ = "and" ~idChar\n  or_ = "or" ~idChar\n  supervised_ = "supervised" ~idChar\n  return_ = "return" ~idChar\n  true_ = "true" ~idChar\n  false_ = "false" ~idChar\n  nil_ = "nil" ~idChar\n  for_ = "for" ~idChar\n  in_ = "in" ~idChar\n  begin_ = "begin" ~idChar\n  rescue_ = "rescue" ~idChar\n  retry_ = "retry" ~idChar\n  each_ = "each" ~idChar\n}'
	},
	'Pizca',
	null,
	'Rule',
	{
		Rule: [
			'define',
			{ sourceInterval: [205, 242] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [212, 242] },
				[
					'star',
					{ sourceInterval: [212, 216] },
					['app', { sourceInterval: [212, 215] }, 'sep', []]
				],
				['app', { sourceInterval: [217, 222] }, 'rule_', []],
				['app', { sourceInterval: [223, 231] }, 'RuleKeys', []],
				['app', { sourceInterval: [232, 237] }, 'Block', []],
				['star', { sourceInterval: [238, 242] }, ['app', { sourceInterval: [238, 241] }, 'sep', []]]
			]
		],
		RuleKeys: [
			'define',
			{ sourceInterval: [245, 299] },
			null,
			[],
			[
				'opt',
				{ sourceInterval: [256, 299] },
				[
					'seq',
					{ sourceInterval: [257, 297] },
					[
						'app',
						{ sourceInterval: [257, 292] },
						'NonemptyListOf',
						[
							['app', { sourceInterval: [272, 283] }, 'BareArg_key', []],
							['app', { sourceInterval: [285, 291] }, 'argSep', []]
						]
					],
					['opt', { sourceInterval: [293, 297] }, ['terminal', { sourceInterval: [293, 296] }, ',']]
				]
			]
		],
		Order: [
			'define',
			{ sourceInterval: [354, 390] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [362, 390] },
				[
					'star',
					{ sourceInterval: [362, 366] },
					['app', { sourceInterval: [362, 365] }, 'sep', []]
				],
				['app', { sourceInterval: [367, 371] }, 'now_', []],
				[
					'star',
					{ sourceInterval: [372, 379] },
					['app', { sourceInterval: [372, 378] }, 'NowKey', []]
				],
				['app', { sourceInterval: [380, 385] }, 'Block', []],
				['star', { sourceInterval: [386, 390] }, ['app', { sourceInterval: [386, 389] }, 'sep', []]]
			]
		],
		NowKey: [
			'define',
			{ sourceInterval: [393, 416] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [402, 416] },
				['app', { sourceInterval: [402, 407] }, 'label', []],
				['app', { sourceInterval: [408, 411] }, 'str', []],
				['opt', { sourceInterval: [412, 416] }, ['terminal', { sourceInterval: [412, 415] }, ',']]
			]
		],
		Steps: [
			'define',
			{ sourceInterval: [487, 499] },
			null,
			[],
			['app', { sourceInterval: [495, 499] }, 'Body', []]
		],
		ExprOnly: [
			'define',
			{ sourceInterval: [537, 552] },
			null,
			[],
			['app', { sourceInterval: [548, 552] }, 'Expr', []]
		],
		Block_do: [
			'define',
			{ sourceInterval: [662, 682] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [662, 675] },
				['app', { sourceInterval: [662, 665] }, 'do_', []],
				['app', { sourceInterval: [666, 670] }, 'Body', []],
				['app', { sourceInterval: [671, 675] }, 'end_', []]
			]
		],
		Block_brace: [
			'define',
			{ sourceInterval: [693, 716] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [693, 705] },
				['terminal', { sourceInterval: [693, 696] }, '{'],
				['app', { sourceInterval: [697, 701] }, 'Body', []],
				['terminal', { sourceInterval: [702, 705] }, '}']
			]
		],
		Block: [
			'define',
			{ sourceInterval: [654, 716] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [662, 716] },
				['app', { sourceInterval: [662, 675] }, 'Block_do', []],
				['app', { sourceInterval: [693, 705] }, 'Block_brace', []]
			]
		],
		Body: [
			'define',
			{ sourceInterval: [720, 755] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [727, 755] },
				[
					'star',
					{ sourceInterval: [727, 731] },
					['app', { sourceInterval: [727, 730] }, 'sep', []]
				],
				[
					'app',
					{ sourceInterval: [732, 750] },
					'ListOf',
					[
						['app', { sourceInterval: [739, 743] }, 'Stmt', []],
						['app', { sourceInterval: [745, 749] }, 'Seps', []]
					]
				],
				['star', { sourceInterval: [751, 755] }, ['app', { sourceInterval: [751, 754] }, 'sep', []]]
			]
		],
		Seps: [
			'define',
			{ sourceInterval: [759, 770] },
			null,
			[],
			['plus', { sourceInterval: [766, 770] }, ['app', { sourceInterval: [766, 769] }, 'sep', []]]
		],
		Stmt: [
			'define',
			{ sourceInterval: [774, 959] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [781, 959] },
				['app', { sourceInterval: [781, 783] }, 'On', []],
				['app', { sourceInterval: [793, 795] }, 'If', []],
				['app', { sourceInterval: [805, 811] }, 'Unless', []],
				['app', { sourceInterval: [821, 826] }, 'Begin', []],
				['app', { sourceInterval: [836, 846] }, 'Supervised', []],
				['app', { sourceInterval: [856, 859] }, 'For', []],
				['app', { sourceInterval: [869, 877] }, 'Modified', []],
				['app', { sourceInterval: [887, 893] }, 'Return', []],
				['app', { sourceInterval: [903, 908] }, 'Retry', []],
				['app', { sourceInterval: [918, 924] }, 'Assign', []],
				['app', { sourceInterval: [934, 941] }, 'Command', []],
				['app', { sourceInterval: [951, 959] }, 'ExprStmt', []]
			]
		],
		Modified: [
			'define',
			{ sourceInterval: [1060, 1130] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1071, 1130] },
				[
					'alt',
					{ sourceInterval: [1072, 1108] },
					['app', { sourceInterval: [1072, 1078] }, 'Return', []],
					['app', { sourceInterval: [1081, 1087] }, 'Assign', []],
					['app', { sourceInterval: [1090, 1097] }, 'Command', []],
					['app', { sourceInterval: [1100, 1108] }, 'ExprStmt', []]
				],
				[
					'alt',
					{ sourceInterval: [1111, 1124] },
					['app', { sourceInterval: [1111, 1114] }, 'if_', []],
					['app', { sourceInterval: [1117, 1124] }, 'unless_', []]
				],
				['app', { sourceInterval: [1126, 1130] }, 'Expr', []]
			]
		],
		Unless: [
			'define',
			{ sourceInterval: [1186, 1238] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1195, 1238] },
				['app', { sourceInterval: [1195, 1202] }, 'unless_', []],
				['app', { sourceInterval: [1203, 1207] }, 'Expr', []],
				[
					'opt',
					{ sourceInterval: [1208, 1214] },
					['app', { sourceInterval: [1208, 1213] }, 'then_', []]
				],
				['app', { sourceInterval: [1215, 1219] }, 'Body', []],
				[
					'opt',
					{ sourceInterval: [1220, 1233] },
					[
						'seq',
						{ sourceInterval: [1221, 1231] },
						['app', { sourceInterval: [1221, 1226] }, 'else_', []],
						['app', { sourceInterval: [1227, 1231] }, 'Body', []]
					]
				],
				['app', { sourceInterval: [1234, 1238] }, 'end_', []]
			]
		],
		On: [
			'define',
			{ sourceInterval: [1305, 1330] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1310, 1330] },
				['app', { sourceInterval: [1310, 1313] }, 'on_', []],
				[
					'alt',
					{ sourceInterval: [1315, 1329] },
					['app', { sourceInterval: [1315, 1319] }, 'Call', []],
					['app', { sourceInterval: [1322, 1329] }, 'Command', []]
				]
			]
		],
		If: [
			'define',
			{ sourceInterval: [1422, 1437] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1427, 1437] },
				['app', { sourceInterval: [1427, 1430] }, 'if_', []],
				['app', { sourceInterval: [1431, 1437] }, 'IfRest', []]
			]
		],
		IfRest_brace: [
			'define',
			{ sourceInterval: [1449, 1493] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1449, 1483] },
				['app', { sourceInterval: [1449, 1453] }, 'Expr', []],
				[
					'opt',
					{ sourceInterval: [1454, 1459] },
					['app', { sourceInterval: [1454, 1458] }, 'Said', []]
				],
				['terminal', { sourceInterval: [1460, 1463] }, '{'],
				['app', { sourceInterval: [1464, 1468] }, 'Body', []],
				['terminal', { sourceInterval: [1469, 1472] }, '}'],
				[
					'opt',
					{ sourceInterval: [1473, 1483] },
					['app', { sourceInterval: [1473, 1482] }, 'BraceTail', []]
				]
			]
		],
		IfRest_end: [
			'define',
			{ sourceInterval: [1505, 1548] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1505, 1535] },
				['app', { sourceInterval: [1505, 1509] }, 'Expr', []],
				[
					'opt',
					{ sourceInterval: [1510, 1515] },
					['app', { sourceInterval: [1510, 1514] }, 'Said', []]
				],
				[
					'opt',
					{ sourceInterval: [1516, 1522] },
					['app', { sourceInterval: [1516, 1521] }, 'then_', []]
				],
				['app', { sourceInterval: [1523, 1527] }, 'Body', []],
				['app', { sourceInterval: [1528, 1535] }, 'EndTail', []]
			]
		],
		IfRest: [
			'define',
			{ sourceInterval: [1440, 1548] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [1449, 1548] },
				['app', { sourceInterval: [1449, 1483] }, 'IfRest_brace', []],
				['app', { sourceInterval: [1505, 1535] }, 'IfRest_end', []]
			]
		],
		BraceTail_elsif: [
			'define',
			{ sourceInterval: [1563, 1605] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1563, 1576] },
				['app', { sourceInterval: [1563, 1569] }, 'elsif_', []],
				['app', { sourceInterval: [1570, 1576] }, 'IfRest', []]
			]
		],
		BraceTail_else: [
			'define',
			{ sourceInterval: [1620, 1661] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1620, 1644] },
				['app', { sourceInterval: [1620, 1625] }, 'else_', []],
				[
					'opt',
					{ sourceInterval: [1626, 1631] },
					['app', { sourceInterval: [1626, 1630] }, 'Said', []]
				],
				['terminal', { sourceInterval: [1632, 1635] }, '{'],
				['app', { sourceInterval: [1636, 1640] }, 'Body', []],
				['terminal', { sourceInterval: [1641, 1644] }, '}']
			]
		],
		BraceTail: [
			'define',
			{ sourceInterval: [1551, 1661] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [1563, 1661] },
				['app', { sourceInterval: [1563, 1576] }, 'BraceTail_elsif', []],
				['app', { sourceInterval: [1620, 1644] }, 'BraceTail_else', []]
			]
		],
		EndTail_elsif: [
			'define',
			{ sourceInterval: [1674, 1718] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1674, 1687] },
				['app', { sourceInterval: [1674, 1680] }, 'elsif_', []],
				['app', { sourceInterval: [1681, 1687] }, 'IfRest', []]
			]
		],
		EndTail_end: [
			'define',
			{ sourceInterval: [1731, 1773] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1731, 1741] },
				[
					'opt',
					{ sourceInterval: [1731, 1736] },
					['app', { sourceInterval: [1731, 1735] }, 'Else', []]
				],
				['app', { sourceInterval: [1737, 1741] }, 'end_', []]
			]
		],
		EndTail: [
			'define',
			{ sourceInterval: [1664, 1773] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [1674, 1773] },
				['app', { sourceInterval: [1674, 1687] }, 'EndTail_elsif', []],
				['app', { sourceInterval: [1731, 1741] }, 'EndTail_end', []]
			]
		],
		Else: [
			'define',
			{ sourceInterval: [1776, 1799] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1783, 1799] },
				['app', { sourceInterval: [1783, 1788] }, 'else_', []],
				[
					'opt',
					{ sourceInterval: [1789, 1794] },
					['app', { sourceInterval: [1789, 1793] }, 'Said', []]
				],
				['app', { sourceInterval: [1795, 1799] }, 'Body', []]
			]
		],
		Said: [
			'define',
			{ sourceInterval: [1802, 1822] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [1809, 1822] },
				['terminal', { sourceInterval: [1809, 1812] }, ','],
				['app', { sourceInterval: [1813, 1818] }, 'label', []],
				['app', { sourceInterval: [1819, 1822] }, 'str', []]
			]
		],
		Begin: [
			'define',
			{ sourceInterval: [1995, 2038] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2003, 2038] },
				['app', { sourceInterval: [2003, 2009] }, 'begin_', []],
				[
					'opt',
					{ sourceInterval: [2010, 2020] },
					['app', { sourceInterval: [2010, 2019] }, 'BeginSaid', []]
				],
				['app', { sourceInterval: [2021, 2025] }, 'Body', []],
				[
					'opt',
					{ sourceInterval: [2026, 2033] },
					['app', { sourceInterval: [2026, 2032] }, 'Rescue', []]
				],
				['app', { sourceInterval: [2034, 2038] }, 'end_', []]
			]
		],
		BeginSaid: [
			'define',
			{ sourceInterval: [2041, 2062] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2053, 2062] },
				['app', { sourceInterval: [2053, 2058] }, 'label', []],
				['app', { sourceInterval: [2059, 2062] }, 'str', []]
			]
		],
		Rescue: [
			'define',
			{ sourceInterval: [2065, 2095] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2074, 2095] },
				['app', { sourceInterval: [2074, 2081] }, 'rescue_', []],
				['app', { sourceInterval: [2082, 2090] }, 'BareArgs', []],
				['app', { sourceInterval: [2091, 2095] }, 'Body', []]
			]
		],
		Retry: [
			'define',
			{ sourceInterval: [2176, 2199] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2184, 2199] },
				['app', { sourceInterval: [2184, 2190] }, 'retry_', []],
				['app', { sourceInterval: [2191, 2199] }, 'BareArgs', []]
			]
		],
		Supervised: [
			'define',
			{ sourceInterval: [2203, 2233] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2216, 2233] },
				['app', { sourceInterval: [2216, 2227] }, 'supervised_', []],
				['app', { sourceInterval: [2228, 2233] }, 'Block', []]
			]
		],
		For: [
			'define',
			{ sourceInterval: [2269, 2309] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2275, 2309] },
				['app', { sourceInterval: [2275, 2279] }, 'for_', []],
				['app', { sourceInterval: [2280, 2285] }, 'ident', []],
				['app', { sourceInterval: [2286, 2289] }, 'in_', []],
				['app', { sourceInterval: [2290, 2294] }, 'Expr', []],
				[
					'opt',
					{ sourceInterval: [2295, 2299] },
					['app', { sourceInterval: [2295, 2298] }, 'do_', []]
				],
				['app', { sourceInterval: [2300, 2304] }, 'Body', []],
				['app', { sourceInterval: [2305, 2309] }, 'end_', []]
			]
		],
		Return: [
			'define',
			{ sourceInterval: [2313, 2334] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2322, 2334] },
				['app', { sourceInterval: [2322, 2329] }, 'return_', []],
				['app', { sourceInterval: [2330, 2334] }, 'Expr', []]
			]
		],
		Assign: [
			'define',
			{ sourceInterval: [2402, 2443] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2411, 2443] },
				['app', { sourceInterval: [2411, 2418] }, 'Postfix', []],
				['app', { sourceInterval: [2419, 2425] }, 'assign', []],
				[
					'alt',
					{ sourceInterval: [2427, 2442] },
					['app', { sourceInterval: [2427, 2435] }, 'BareCall', []],
					['app', { sourceInterval: [2438, 2442] }, 'Expr', []]
				]
			]
		],
		Command: [
			'define',
			{ sourceInterval: [2544, 2586] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2554, 2586] },
				['app', { sourceInterval: [2554, 2559] }, 'ident', []],
				[
					'not',
					{ sourceInterval: [2560, 2564] },
					['terminal', { sourceInterval: [2561, 2564] }, '(']
				],
				[
					'not',
					{ sourceInterval: [2565, 2569] },
					['terminal', { sourceInterval: [2566, 2569] }, '.']
				],
				['app', { sourceInterval: [2570, 2578] }, 'BareArgs', []],
				[
					'not',
					{ sourceInterval: [2579, 2586] },
					['app', { sourceInterval: [2580, 2586] }, 'goesOn', []]
				]
			]
		],
		BareCall: [
			'define',
			{ sourceInterval: [2589, 2665] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2600, 2665] },
				['app', { sourceInterval: [2600, 2605] }, 'ident', []],
				[
					'not',
					{ sourceInterval: [2606, 2610] },
					['terminal', { sourceInterval: [2607, 2610] }, '(']
				],
				[
					'not',
					{ sourceInterval: [2611, 2615] },
					['terminal', { sourceInterval: [2612, 2615] }, '.']
				],
				[
					'not',
					{ sourceInterval: [2616, 2620] },
					['terminal', { sourceInterval: [2617, 2620] }, '-']
				],
				[
					'app',
					{ sourceInterval: [2621, 2652] },
					'NonemptyListOf',
					[
						['app', { sourceInterval: [2636, 2643] }, 'BareArg', []],
						['app', { sourceInterval: [2645, 2651] }, 'argSep', []]
					]
				],
				[
					'opt',
					{ sourceInterval: [2653, 2657] },
					['terminal', { sourceInterval: [2653, 2656] }, ',']
				],
				[
					'not',
					{ sourceInterval: [2658, 2665] },
					['app', { sourceInterval: [2659, 2665] }, 'goesOn', []]
				]
			]
		],
		ExprStmt: [
			'define',
			{ sourceInterval: [2669, 2684] },
			null,
			[],
			['app', { sourceInterval: [2680, 2684] }, 'Expr', []]
		],
		BareArgs: [
			'define',
			{ sourceInterval: [2764, 2819] },
			null,
			[],
			[
				'opt',
				{ sourceInterval: [2775, 2819] },
				[
					'seq',
					{ sourceInterval: [2776, 2817] },
					[
						'not',
						{ sourceInterval: [2776, 2780] },
						['terminal', { sourceInterval: [2777, 2780] }, '-']
					],
					[
						'app',
						{ sourceInterval: [2781, 2812] },
						'NonemptyListOf',
						[
							['app', { sourceInterval: [2796, 2803] }, 'BareArg', []],
							['app', { sourceInterval: [2805, 2811] }, 'argSep', []]
						]
					],
					[
						'opt',
						{ sourceInterval: [2813, 2817] },
						['terminal', { sourceInterval: [2813, 2816] }, ',']
					]
				]
			]
		],
		BareArg_key: [
			'define',
			{ sourceInterval: [2832, 2850] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [2832, 2842] },
				['app', { sourceInterval: [2832, 2837] }, 'label', []],
				['app', { sourceInterval: [2838, 2842] }, 'Expr', []]
			]
		],
		BareArg_value: [
			'define',
			{ sourceInterval: [2863, 2883] },
			null,
			[],
			['app', { sourceInterval: [2863, 2867] }, 'Expr', []]
		],
		BareArg: [
			'define',
			{ sourceInterval: [2822, 2883] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [2832, 2883] },
				['app', { sourceInterval: [2832, 2842] }, 'BareArg_key', []],
				['app', { sourceInterval: [2863, 2867] }, 'BareArg_value', []]
			]
		],
		argSep: [
			'define',
			{ sourceInterval: [2886, 2916] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [2895, 2916] },
				['terminal', { sourceInterval: [2895, 2898] }, ','],
				[
					'lookahead',
					{ sourceInterval: [2910, 2916] },
					['app', { sourceInterval: [2911, 2916] }, 'label', []]
				]
			]
		],
		Expr: [
			'define',
			{ sourceInterval: [3074, 3104] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3081, 3104] },
				['app', { sourceInterval: [3081, 3083] }, 'Or', []],
				[
					'opt',
					{ sourceInterval: [3084, 3104] },
					[
						'seq',
						{ sourceInterval: [3085, 3102] },
						['terminal', { sourceInterval: [3085, 3088] }, '?'],
						['app', { sourceInterval: [3089, 3093] }, 'Expr', []],
						['terminal', { sourceInterval: [3094, 3097] }, ':'],
						['app', { sourceInterval: [3098, 3102] }, 'Expr', []]
					]
				]
			]
		],
		Or: [
			'define',
			{ sourceInterval: [3107, 3127] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3112, 3127] },
				['app', { sourceInterval: [3112, 3115] }, 'And', []],
				[
					'star',
					{ sourceInterval: [3116, 3127] },
					[
						'seq',
						{ sourceInterval: [3117, 3125] },
						['app', { sourceInterval: [3117, 3121] }, 'orOp', []],
						['app', { sourceInterval: [3122, 3125] }, 'And', []]
					]
				]
			]
		],
		And: [
			'define',
			{ sourceInterval: [3130, 3151] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3136, 3151] },
				['app', { sourceInterval: [3136, 3139] }, 'Not', []],
				[
					'star',
					{ sourceInterval: [3140, 3151] },
					[
						'seq',
						{ sourceInterval: [3141, 3149] },
						['app', { sourceInterval: [3141, 3145] }, 'and_', []],
						['app', { sourceInterval: [3146, 3149] }, 'Not', []]
					]
				]
			]
		],
		Not_not: [
			'define',
			{ sourceInterval: [3160, 3176] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3160, 3168] },
				['app', { sourceInterval: [3160, 3164] }, 'not_', []],
				['app', { sourceInterval: [3165, 3168] }, 'Not', []]
			]
		],
		Not: [
			'define',
			{ sourceInterval: [3154, 3192] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [3160, 3192] },
				['app', { sourceInterval: [3160, 3168] }, 'Not_not', []],
				['app', { sourceInterval: [3185, 3192] }, 'Compare', []]
			]
		],
		Compare: [
			'define',
			{ sourceInterval: [3195, 3225] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3205, 3225] },
				['app', { sourceInterval: [3205, 3208] }, 'Sum', []],
				[
					'opt',
					{ sourceInterval: [3209, 3225] },
					[
						'seq',
						{ sourceInterval: [3210, 3223] },
						['app', { sourceInterval: [3210, 3219] }, 'compareOp', []],
						['app', { sourceInterval: [3220, 3223] }, 'Sum', []]
					]
				]
			]
		],
		Sum: [
			'define',
			{ sourceInterval: [3228, 3258] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3234, 3258] },
				['app', { sourceInterval: [3234, 3241] }, 'Product', []],
				[
					'star',
					{ sourceInterval: [3242, 3258] },
					[
						'seq',
						{ sourceInterval: [3243, 3256] },
						['app', { sourceInterval: [3243, 3248] }, 'sumOp', []],
						['app', { sourceInterval: [3249, 3256] }, 'Product', []]
					]
				]
			]
		],
		Product: [
			'define',
			{ sourceInterval: [3261, 3295] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3271, 3295] },
				['app', { sourceInterval: [3271, 3276] }, 'Unary', []],
				[
					'star',
					{ sourceInterval: [3277, 3295] },
					[
						'seq',
						{ sourceInterval: [3278, 3293] },
						['app', { sourceInterval: [3278, 3287] }, 'productOp', []],
						['app', { sourceInterval: [3288, 3293] }, 'Unary', []]
					]
				]
			]
		],
		Unary_neg: [
			'define',
			{ sourceInterval: [3373, 3399] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3373, 3391] },
				['terminal', { sourceInterval: [3373, 3376] }, '-'],
				[
					'not',
					{ sourceInterval: [3377, 3383] },
					['app', { sourceInterval: [3378, 3383] }, 'digit', []]
				],
				['app', { sourceInterval: [3384, 3391] }, 'Postfix', []]
			]
		],
		Unary: [
			'define',
			{ sourceInterval: [3365, 3417] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [3373, 3417] },
				['app', { sourceInterval: [3373, 3391] }, 'Unary_neg', []],
				['app', { sourceInterval: [3410, 3417] }, 'Postfix', []]
			]
		],
		Postfix: [
			'define',
			{ sourceInterval: [3580, 3605] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3590, 3605] },
				['app', { sourceInterval: [3590, 3597] }, 'Primary', []],
				[
					'star',
					{ sourceInterval: [3598, 3605] },
					['app', { sourceInterval: [3598, 3604] }, 'PostOp', []]
				]
			]
		],
		PostOp_each: [
			'define',
			{ sourceInterval: [3617, 3668] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3617, 3659] },
				['terminal', { sourceInterval: [3617, 3620] }, '.'],
				['app', { sourceInterval: [3621, 3626] }, 'each_', []],
				[
					'opt',
					{ sourceInterval: [3627, 3636] },
					['app', { sourceInterval: [3627, 3635] }, 'CallArgs', []]
				],
				[
					'alt',
					{ sourceInterval: [3638, 3658] },
					['app', { sourceInterval: [3638, 3648] }, 'BraceBlock', []],
					['app', { sourceInterval: [3651, 3658] }, 'DoBlock', []]
				]
			]
		],
		PostOp_dot: [
			'define',
			{ sourceInterval: [3680, 3731] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3680, 3710] },
				['terminal', { sourceInterval: [3680, 3683] }, '.'],
				['app', { sourceInterval: [3684, 3688] }, 'name', []],
				[
					'opt',
					{ sourceInterval: [3689, 3698] },
					['app', { sourceInterval: [3689, 3697] }, 'CallArgs', []]
				],
				[
					'opt',
					{ sourceInterval: [3699, 3710] },
					['app', { sourceInterval: [3699, 3709] }, 'BraceBlock', []]
				]
			]
		],
		PostOp_safe: [
			'define',
			{ sourceInterval: [3743, 3795] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3743, 3774] },
				['terminal', { sourceInterval: [3743, 3747] }, '&.'],
				['app', { sourceInterval: [3748, 3752] }, 'name', []],
				[
					'opt',
					{ sourceInterval: [3753, 3762] },
					['app', { sourceInterval: [3753, 3761] }, 'CallArgs', []]
				],
				[
					'opt',
					{ sourceInterval: [3763, 3774] },
					['app', { sourceInterval: [3763, 3773] }, 'BraceBlock', []]
				]
			]
		],
		PostOp_index: [
			'define',
			{ sourceInterval: [3807, 3860] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3807, 3827] },
				['terminal', { sourceInterval: [3807, 3810] }, '['],
				[
					'star',
					{ sourceInterval: [3811, 3814] },
					['app', { sourceInterval: [3811, 3813] }, 'nl', []]
				],
				['app', { sourceInterval: [3815, 3819] }, 'Expr', []],
				[
					'star',
					{ sourceInterval: [3820, 3823] },
					['app', { sourceInterval: [3820, 3822] }, 'nl', []]
				],
				['terminal', { sourceInterval: [3824, 3827] }, ']']
			]
		],
		PostOp: [
			'define',
			{ sourceInterval: [3608, 3860] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [3617, 3860] },
				['app', { sourceInterval: [3617, 3659] }, 'PostOp_each', []],
				['app', { sourceInterval: [3680, 3710] }, 'PostOp_dot', []],
				['app', { sourceInterval: [3743, 3774] }, 'PostOp_safe', []],
				['app', { sourceInterval: [3807, 3827] }, 'PostOp_index', []]
			]
		],
		BraceBlock: [
			'define',
			{ sourceInterval: [3864, 3901] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3877, 3901] },
				['terminal', { sourceInterval: [3877, 3880] }, '{'],
				[
					'opt',
					{ sourceInterval: [3881, 3892] },
					['app', { sourceInterval: [3881, 3891] }, 'BlockParam', []]
				],
				['app', { sourceInterval: [3893, 3897] }, 'Body', []],
				['terminal', { sourceInterval: [3898, 3901] }, '}']
			]
		],
		DoBlock: [
			'define',
			{ sourceInterval: [3904, 3939] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [3914, 3939] },
				['app', { sourceInterval: [3914, 3917] }, 'do_', []],
				[
					'opt',
					{ sourceInterval: [3918, 3929] },
					['app', { sourceInterval: [3918, 3928] }, 'BlockParam', []]
				],
				['app', { sourceInterval: [3930, 3934] }, 'Body', []],
				['app', { sourceInterval: [3935, 3939] }, 'end_', []]
			]
		],
		BlockParam: [
			'define',
			{ sourceInterval: [3994, 4033] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4007, 4033] },
				['terminal', { sourceInterval: [4007, 4010] }, '|'],
				['app', { sourceInterval: [4011, 4016] }, 'ident', []],
				[
					'opt',
					{ sourceInterval: [4017, 4029] },
					[
						'seq',
						{ sourceInterval: [4018, 4027] },
						['terminal', { sourceInterval: [4018, 4021] }, ','],
						['app', { sourceInterval: [4022, 4027] }, 'ident', []]
					]
				],
				['terminal', { sourceInterval: [4030, 4033] }, '|']
			]
		],
		Primary_paren: [
			'define',
			{ sourceInterval: [4047, 4069] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4047, 4059] },
				['terminal', { sourceInterval: [4047, 4050] }, '('],
				['app', { sourceInterval: [4051, 4055] }, 'Expr', []],
				['terminal', { sourceInterval: [4056, 4059] }, ')']
			]
		],
		Primary: [
			'define',
			{ sourceInterval: [4037, 4303] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [4047, 4303] },
				['app', { sourceInterval: [4047, 4059] }, 'Primary_paren', []],
				['app', { sourceInterval: [4082, 4086] }, 'List', []],
				['app', { sourceInterval: [4099, 4103] }, 'Hash', []],
				['app', { sourceInterval: [4116, 4118] }, 'If', []],
				['app', { sourceInterval: [4131, 4137] }, 'number', []],
				['app', { sourceInterval: [4150, 4156] }, 'symbol', []],
				['app', { sourceInterval: [4169, 4172] }, 'str', []],
				['app', { sourceInterval: [4185, 4190] }, 'true_', []],
				['app', { sourceInterval: [4203, 4209] }, 'false_', []],
				['app', { sourceInterval: [4222, 4226] }, 'nil_', []],
				['app', { sourceInterval: [4239, 4248] }, 'dateToday', []],
				['app', { sourceInterval: [4261, 4268] }, 'timeNow', []],
				['app', { sourceInterval: [4281, 4285] }, 'Call', []],
				['app', { sourceInterval: [4298, 4303] }, 'ident', []]
			]
		],
		Call: [
			'define',
			{ sourceInterval: [4307, 4328] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4314, 4328] },
				['app', { sourceInterval: [4314, 4319] }, 'ident', []],
				['app', { sourceInterval: [4320, 4328] }, 'CallArgs', []]
			]
		],
		CallArgs: [
			'define',
			{ sourceInterval: [4403, 4461] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4414, 4461] },
				['terminal', { sourceInterval: [4414, 4417] }, '('],
				[
					'star',
					{ sourceInterval: [4418, 4421] },
					['app', { sourceInterval: [4418, 4420] }, 'nl', []]
				],
				[
					'app',
					{ sourceInterval: [4422, 4442] },
					'ListOf',
					[
						['app', { sourceInterval: [4429, 4432] }, 'Arg', []],
						['app', { sourceInterval: [4434, 4441] }, 'callSep', []]
					]
				],
				[
					'opt',
					{ sourceInterval: [4443, 4453] },
					[
						'seq',
						{ sourceInterval: [4444, 4451] },
						[
							'star',
							{ sourceInterval: [4444, 4447] },
							['app', { sourceInterval: [4444, 4446] }, 'nl', []]
						],
						['terminal', { sourceInterval: [4448, 4451] }, ',']
					]
				],
				[
					'star',
					{ sourceInterval: [4454, 4457] },
					['app', { sourceInterval: [4454, 4456] }, 'nl', []]
				],
				['terminal', { sourceInterval: [4458, 4461] }, ')']
			]
		],
		callSep: [
			'define',
			{ sourceInterval: [4464, 4516] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4474, 4516] },
				[
					'star',
					{ sourceInterval: [4474, 4487] },
					[
						'alt',
						{ sourceInterval: [4475, 4485] },
						['app', { sourceInterval: [4475, 4477] }, 'nl', []],
						['app', { sourceInterval: [4480, 4485] }, 'space', []]
					]
				],
				[
					'alt',
					{ sourceInterval: [4489, 4501] },
					['terminal', { sourceInterval: [4489, 4492] }, ','],
					[
						'lookahead',
						{ sourceInterval: [4495, 4501] },
						['app', { sourceInterval: [4496, 4501] }, 'label', []]
					]
				],
				[
					'star',
					{ sourceInterval: [4503, 4516] },
					[
						'alt',
						{ sourceInterval: [4504, 4514] },
						['app', { sourceInterval: [4504, 4506] }, 'nl', []],
						['app', { sourceInterval: [4509, 4514] }, 'space', []]
					]
				]
			]
		],
		Arg_key: [
			'define',
			{ sourceInterval: [4579, 4601] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4579, 4593] },
				['app', { sourceInterval: [4579, 4584] }, 'label', []],
				[
					'star',
					{ sourceInterval: [4585, 4588] },
					['app', { sourceInterval: [4585, 4587] }, 'nl', []]
				],
				['app', { sourceInterval: [4589, 4593] }, 'Expr', []]
			]
		],
		Arg_pass: [
			'define',
			{ sourceInterval: [4610, 4633] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4610, 4620] },
				['terminal', { sourceInterval: [4610, 4613] }, '&'],
				['app', { sourceInterval: [4614, 4620] }, 'symbol', []]
			]
		],
		Arg_value: [
			'define',
			{ sourceInterval: [4642, 4666] },
			null,
			[],
			['app', { sourceInterval: [4642, 4646] }, 'Expr', []]
		],
		Arg: [
			'define',
			{ sourceInterval: [4573, 4666] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [4579, 4666] },
				['app', { sourceInterval: [4579, 4593] }, 'Arg_key', []],
				['app', { sourceInterval: [4610, 4620] }, 'Arg_pass', []],
				['app', { sourceInterval: [4642, 4646] }, 'Arg_value', []]
			]
		],
		List: [
			'define',
			{ sourceInterval: [4670, 4725] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4677, 4725] },
				['terminal', { sourceInterval: [4677, 4680] }, '['],
				[
					'star',
					{ sourceInterval: [4681, 4684] },
					['app', { sourceInterval: [4681, 4683] }, 'nl', []]
				],
				[
					'app',
					{ sourceInterval: [4685, 4706] },
					'ListOf',
					[
						['app', { sourceInterval: [4692, 4696] }, 'Expr', []],
						['app', { sourceInterval: [4698, 4705] }, 'listSep', []]
					]
				],
				[
					'opt',
					{ sourceInterval: [4707, 4717] },
					[
						'seq',
						{ sourceInterval: [4708, 4715] },
						[
							'star',
							{ sourceInterval: [4708, 4711] },
							['app', { sourceInterval: [4708, 4710] }, 'nl', []]
						],
						['terminal', { sourceInterval: [4712, 4715] }, ',']
					]
				],
				[
					'star',
					{ sourceInterval: [4718, 4721] },
					['app', { sourceInterval: [4718, 4720] }, 'nl', []]
				],
				['terminal', { sourceInterval: [4722, 4725] }, ']']
			]
		],
		listSep: [
			'define',
			{ sourceInterval: [4728, 4769] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4738, 4769] },
				[
					'star',
					{ sourceInterval: [4738, 4751] },
					[
						'alt',
						{ sourceInterval: [4739, 4749] },
						['app', { sourceInterval: [4739, 4741] }, 'nl', []],
						['app', { sourceInterval: [4744, 4749] }, 'space', []]
					]
				],
				['terminal', { sourceInterval: [4752, 4755] }, ','],
				[
					'star',
					{ sourceInterval: [4756, 4769] },
					[
						'alt',
						{ sourceInterval: [4757, 4767] },
						['app', { sourceInterval: [4757, 4759] }, 'nl', []],
						['app', { sourceInterval: [4762, 4767] }, 'space', []]
					]
				]
			]
		],
		Hash: [
			'define',
			{ sourceInterval: [4773, 4828] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4780, 4828] },
				['terminal', { sourceInterval: [4780, 4783] }, '{'],
				[
					'star',
					{ sourceInterval: [4784, 4787] },
					['app', { sourceInterval: [4784, 4786] }, 'nl', []]
				],
				[
					'app',
					{ sourceInterval: [4788, 4809] },
					'ListOf',
					[
						['app', { sourceInterval: [4795, 4799] }, 'Pair', []],
						['app', { sourceInterval: [4801, 4808] }, 'callSep', []]
					]
				],
				[
					'opt',
					{ sourceInterval: [4810, 4820] },
					[
						'seq',
						{ sourceInterval: [4811, 4818] },
						[
							'star',
							{ sourceInterval: [4811, 4814] },
							['app', { sourceInterval: [4811, 4813] }, 'nl', []]
						],
						['terminal', { sourceInterval: [4815, 4818] }, ',']
					]
				],
				[
					'star',
					{ sourceInterval: [4821, 4824] },
					['app', { sourceInterval: [4821, 4823] }, 'nl', []]
				],
				['terminal', { sourceInterval: [4825, 4828] }, '}']
			]
		],
		Pair: [
			'define',
			{ sourceInterval: [4831, 4852] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [4838, 4852] },
				['app', { sourceInterval: [4838, 4843] }, 'label', []],
				[
					'star',
					{ sourceInterval: [4844, 4847] },
					['app', { sourceInterval: [4844, 4846] }, 'nl', []]
				],
				['app', { sourceInterval: [4848, 4852] }, 'Expr', []]
			]
		],
		space: [
			'override',
			{ sourceInterval: [4954, 4990] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [4963, 4990] },
				['terminal', { sourceInterval: [4963, 4966] }, ' '],
				['terminal', { sourceInterval: [4969, 4973] }, '\t'],
				['terminal', { sourceInterval: [4976, 4980] }, '\r'],
				['app', { sourceInterval: [4983, 4990] }, 'comment', []]
			]
		],
		comment: [
			'define',
			{ sourceInterval: [4993, 5019] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [5003, 5019] },
				['terminal', { sourceInterval: [5003, 5006] }, '#'],
				[
					'star',
					{ sourceInterval: [5007, 5019] },
					[
						'seq',
						{ sourceInterval: [5008, 5017] },
						[
							'not',
							{ sourceInterval: [5008, 5013] },
							['terminal', { sourceInterval: [5009, 5013] }, '\n']
						],
						['app', { sourceInterval: [5014, 5017] }, 'any', []]
					]
				]
			]
		],
		nl: [
			'define',
			{ sourceInterval: [5022, 5031] },
			null,
			[],
			['terminal', { sourceInterval: [5027, 5031] }, '\n']
		],
		sep: [
			'define',
			{ sourceInterval: [5034, 5050] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [5040, 5050] },
				['terminal', { sourceInterval: [5040, 5044] }, '\n'],
				['terminal', { sourceInterval: [5047, 5050] }, ';']
			]
		],
		goesOn: [
			'define',
			{ sourceInterval: [5214, 5326] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [5223, 5326] },
				[
					'star',
					{ sourceInterval: [5223, 5253] },
					[
						'alt',
						{ sourceInterval: [5224, 5251] },
						['terminal', { sourceInterval: [5224, 5227] }, ' '],
						['terminal', { sourceInterval: [5230, 5234] }, '\t'],
						['terminal', { sourceInterval: [5237, 5241] }, '\r'],
						['app', { sourceInterval: [5244, 5251] }, 'comment', []]
					]
				],
				[
					'not',
					{ sourceInterval: [5254, 5322] },
					[
						'alt',
						{ sourceInterval: [5256, 5321] },
						['app', { sourceInterval: [5256, 5259] }, 'sep', []],
						['terminal', { sourceInterval: [5262, 5265] }, '}'],
						['app', { sourceInterval: [5268, 5272] }, 'end_', []],
						['app', { sourceInterval: [5275, 5280] }, 'else_', []],
						['app', { sourceInterval: [5283, 5289] }, 'elsif_', []],
						['app', { sourceInterval: [5292, 5299] }, 'rescue_', []],
						['app', { sourceInterval: [5302, 5305] }, 'if_', []],
						['app', { sourceInterval: [5308, 5315] }, 'unless_', []],
						['app', { sourceInterval: [5318, 5321] }, 'end', []]
					]
				],
				['app', { sourceInterval: [5323, 5326] }, 'any', []]
			]
		],
		idStart: [
			'define',
			{ sourceInterval: [5330, 5354] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [5340, 5354] },
				['range', { sourceInterval: [5340, 5348] }, 'a', 'z'],
				['terminal', { sourceInterval: [5351, 5354] }, '_']
			]
		],
		idChar: [
			'define',
			{ sourceInterval: [5357, 5397] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [5366, 5397] },
				['range', { sourceInterval: [5366, 5374] }, 'a', 'z'],
				['range', { sourceInterval: [5377, 5385] }, '0', '9'],
				['terminal', { sourceInterval: [5388, 5391] }, '_'],
				['terminal', { sourceInterval: [5394, 5397] }, '?']
			]
		],
		name: [
			'define',
			{ sourceInterval: [5450, 5507] },
			'a name',
			[],
			[
				'seq',
				{ sourceInterval: [5466, 5507] },
				['app', { sourceInterval: [5466, 5473] }, 'idStart', []],
				[
					'star',
					{ sourceInterval: [5474, 5502] },
					[
						'alt',
						{ sourceInterval: [5475, 5500] },
						['range', { sourceInterval: [5475, 5483] }, 'a', 'z'],
						['range', { sourceInterval: [5486, 5494] }, '0', '9'],
						['terminal', { sourceInterval: [5497, 5500] }, '_']
					]
				],
				[
					'opt',
					{ sourceInterval: [5503, 5507] },
					['terminal', { sourceInterval: [5503, 5506] }, '?']
				]
			]
		],
		ident: [
			'define',
			{ sourceInterval: [5510, 5552] },
			'a name',
			[],
			[
				'seq',
				{ sourceInterval: [5527, 5552] },
				[
					'not',
					{ sourceInterval: [5527, 5535] },
					['app', { sourceInterval: [5528, 5535] }, 'keyword', []]
				],
				['app', { sourceInterval: [5536, 5540] }, 'name', []],
				[
					'not',
					{ sourceInterval: [5541, 5552] },
					[
						'seq',
						{ sourceInterval: [5543, 5551] },
						['terminal', { sourceInterval: [5543, 5546] }, ':'],
						[
							'not',
							{ sourceInterval: [5547, 5551] },
							['terminal', { sourceInterval: [5548, 5551] }, ':']
						]
					]
				]
			]
		],
		label: [
			'define',
			{ sourceInterval: [5583, 5615] },
			'a `key:`',
			[],
			[
				'seq',
				{ sourceInterval: [5602, 5615] },
				['app', { sourceInterval: [5602, 5606] }, 'name', []],
				['terminal', { sourceInterval: [5607, 5610] }, ':'],
				[
					'not',
					{ sourceInterval: [5611, 5615] },
					['terminal', { sourceInterval: [5612, 5615] }, ':']
				]
			]
		],
		symbol: [
			'define',
			{ sourceInterval: [5618, 5679] },
			'a :symbol',
			[],
			[
				'seq',
				{ sourceInterval: [5639, 5679] },
				['terminal', { sourceInterval: [5639, 5642] }, ':'],
				['app', { sourceInterval: [5643, 5650] }, 'idStart', []],
				[
					'star',
					{ sourceInterval: [5651, 5679] },
					[
						'alt',
						{ sourceInterval: [5652, 5677] },
						['range', { sourceInterval: [5652, 5660] }, 'a', 'z'],
						['range', { sourceInterval: [5663, 5671] }, '0', '9'],
						['terminal', { sourceInterval: [5674, 5677] }, '_']
					]
				]
			]
		],
		number: [
			'define',
			{ sourceInterval: [5682, 5727] },
			'a number',
			[],
			[
				'seq',
				{ sourceInterval: [5702, 5727] },
				[
					'opt',
					{ sourceInterval: [5702, 5706] },
					['terminal', { sourceInterval: [5702, 5705] }, '-']
				],
				[
					'plus',
					{ sourceInterval: [5707, 5713] },
					['app', { sourceInterval: [5707, 5712] }, 'digit', []]
				],
				[
					'opt',
					{ sourceInterval: [5714, 5727] },
					[
						'seq',
						{ sourceInterval: [5715, 5725] },
						['terminal', { sourceInterval: [5715, 5718] }, '.'],
						[
							'plus',
							{ sourceInterval: [5719, 5725] },
							['app', { sourceInterval: [5719, 5724] }, 'digit', []]
						]
					]
				]
			]
		],
		str: [
			'define',
			{ sourceInterval: [5731, 5762] },
			'a quoted string',
			[],
			[
				'alt',
				{ sourceInterval: [5755, 5762] },
				['app', { sourceInterval: [5755, 5757] }, 'dq', []],
				['app', { sourceInterval: [5760, 5762] }, 'sq', []]
			]
		],
		dq: [
			'define',
			{ sourceInterval: [5765, 5787] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [5770, 5787] },
				['terminal', { sourceInterval: [5770, 5774] }, '"'],
				[
					'star',
					{ sourceInterval: [5775, 5782] },
					['app', { sourceInterval: [5775, 5781] }, 'dqChar', []]
				],
				['terminal', { sourceInterval: [5783, 5787] }, '"']
			]
		],
		dqChar: [
			'define',
			{ sourceInterval: [5790, 5835] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [5799, 5835] },
				['app', { sourceInterval: [5799, 5805] }, 'interp', []],
				['app', { sourceInterval: [5808, 5814] }, 'escape', []],
				[
					'seq',
					{ sourceInterval: [5817, 5835] },
					[
						'not',
						{ sourceInterval: [5817, 5831] },
						[
							'alt',
							{ sourceInterval: [5819, 5830] },
							['terminal', { sourceInterval: [5819, 5823] }, '"'],
							['terminal', { sourceInterval: [5826, 5830] }, '\n']
						]
					],
					['app', { sourceInterval: [5832, 5835] }, 'any', []]
				]
			]
		],
		interp: [
			'define',
			{ sourceInterval: [5910, 5939] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [5919, 5939] },
				['terminal', { sourceInterval: [5919, 5923] }, '#{'],
				[
					'star',
					{ sourceInterval: [5924, 5935] },
					['app', { sourceInterval: [5924, 5934] }, 'interpChar', []]
				],
				['terminal', { sourceInterval: [5936, 5939] }, '}']
			]
		],
		interpChar_nested: [
			'define',
			{ sourceInterval: [5955, 5985] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [5955, 5974] },
				['terminal', { sourceInterval: [5955, 5958] }, '{'],
				[
					'star',
					{ sourceInterval: [5959, 5970] },
					['app', { sourceInterval: [5959, 5969] }, 'interpChar', []]
				],
				['terminal', { sourceInterval: [5971, 5974] }, '}']
			]
		],
		interpChar_dq: [
			'define',
			{ sourceInterval: [6001, 6039] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6001, 6032] },
				['terminal', { sourceInterval: [6001, 6005] }, '"'],
				[
					'star',
					{ sourceInterval: [6006, 6027] },
					[
						'seq',
						{ sourceInterval: [6007, 6025] },
						[
							'not',
							{ sourceInterval: [6007, 6021] },
							[
								'alt',
								{ sourceInterval: [6009, 6020] },
								['terminal', { sourceInterval: [6009, 6013] }, '"'],
								['terminal', { sourceInterval: [6016, 6020] }, '\n']
							]
						],
						['app', { sourceInterval: [6022, 6025] }, 'any', []]
					]
				],
				['terminal', { sourceInterval: [6028, 6032] }, '"']
			]
		],
		interpChar_sq: [
			'define',
			{ sourceInterval: [6055, 6090] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6055, 6083] },
				['terminal', { sourceInterval: [6055, 6058] }, "'"],
				[
					'star',
					{ sourceInterval: [6059, 6079] },
					[
						'seq',
						{ sourceInterval: [6060, 6077] },
						[
							'not',
							{ sourceInterval: [6060, 6073] },
							[
								'alt',
								{ sourceInterval: [6062, 6072] },
								['terminal', { sourceInterval: [6062, 6065] }, "'"],
								['terminal', { sourceInterval: [6068, 6072] }, '\n']
							]
						],
						['app', { sourceInterval: [6074, 6077] }, 'any', []]
					]
				],
				['terminal', { sourceInterval: [6080, 6083] }, "'"]
			]
		],
		interpChar_char: [
			'define',
			{ sourceInterval: [6106, 6132] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6106, 6123] },
				[
					'not',
					{ sourceInterval: [6106, 6119] },
					[
						'alt',
						{ sourceInterval: [6108, 6118] },
						['terminal', { sourceInterval: [6108, 6111] }, '}'],
						['terminal', { sourceInterval: [6114, 6118] }, '\n']
					]
				],
				['app', { sourceInterval: [6120, 6123] }, 'any', []]
			]
		],
		interpChar: [
			'define',
			{ sourceInterval: [5942, 6132] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [5955, 6132] },
				['app', { sourceInterval: [5955, 5974] }, 'interpChar_nested', []],
				['app', { sourceInterval: [6001, 6032] }, 'interpChar_dq', []],
				['app', { sourceInterval: [6055, 6083] }, 'interpChar_sq', []],
				['app', { sourceInterval: [6106, 6123] }, 'interpChar_char', []]
			]
		],
		sq: [
			'define',
			{ sourceInterval: [6135, 6155] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6140, 6155] },
				['terminal', { sourceInterval: [6140, 6143] }, "'"],
				[
					'star',
					{ sourceInterval: [6144, 6151] },
					['app', { sourceInterval: [6144, 6150] }, 'sqChar', []]
				],
				['terminal', { sourceInterval: [6152, 6155] }, "'"]
			]
		],
		sqChar: [
			'define',
			{ sourceInterval: [6158, 6193] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6167, 6193] },
				['app', { sourceInterval: [6167, 6173] }, 'escape', []],
				[
					'seq',
					{ sourceInterval: [6176, 6193] },
					[
						'not',
						{ sourceInterval: [6176, 6189] },
						[
							'alt',
							{ sourceInterval: [6178, 6188] },
							['terminal', { sourceInterval: [6178, 6181] }, "'"],
							['terminal', { sourceInterval: [6184, 6188] }, '\n']
						]
					],
					['app', { sourceInterval: [6190, 6193] }, 'any', []]
				]
			]
		],
		escape: [
			'define',
			{ sourceInterval: [6196, 6219] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6205, 6219] },
				['terminal', { sourceInterval: [6205, 6209] }, '\\'],
				[
					'not',
					{ sourceInterval: [6210, 6215] },
					['terminal', { sourceInterval: [6211, 6215] }, '\n']
				],
				['app', { sourceInterval: [6216, 6219] }, 'any', []]
			]
		],
		dateToday: [
			'define',
			{ sourceInterval: [6412, 6476] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6424, 6476] },
				['terminal', { sourceInterval: [6424, 6431] }, 'Date.'],
				[
					'alt',
					{ sourceInterval: [6433, 6467] },
					['terminal', { sourceInterval: [6433, 6440] }, 'today'],
					['terminal', { sourceInterval: [6443, 6453] }, 'tomorrow'],
					['terminal', { sourceInterval: [6456, 6467] }, 'yesterday']
				],
				[
					'not',
					{ sourceInterval: [6469, 6476] },
					['app', { sourceInterval: [6470, 6476] }, 'idChar', []]
				]
			]
		],
		timeNow: [
			'define',
			{ sourceInterval: [6564, 6611] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6574, 6611] },
				[
					'alt',
					{ sourceInterval: [6575, 6602] },
					['terminal', { sourceInterval: [6575, 6589] }, 'Time.current'],
					['terminal', { sourceInterval: [6592, 6602] }, 'Time.now']
				],
				[
					'not',
					{ sourceInterval: [6604, 6611] },
					['app', { sourceInterval: [6605, 6611] }, 'idChar', []]
				]
			]
		],
		assign: [
			'define',
			{ sourceInterval: [6615, 6632] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6624, 6632] },
				['terminal', { sourceInterval: [6624, 6627] }, '='],
				[
					'not',
					{ sourceInterval: [6628, 6632] },
					['terminal', { sourceInterval: [6629, 6632] }, '=']
				]
			]
		],
		orOp: [
			'define',
			{ sourceInterval: [6635, 6652] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6642, 6652] },
				['app', { sourceInterval: [6642, 6645] }, 'or_', []],
				['terminal', { sourceInterval: [6648, 6652] }, '||']
			]
		],
		compareOp: [
			'define',
			{ sourceInterval: [6655, 6704] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6667, 6704] },
				['terminal', { sourceInterval: [6667, 6671] }, '=='],
				['terminal', { sourceInterval: [6674, 6678] }, '!='],
				['terminal', { sourceInterval: [6681, 6685] }, '<='],
				['terminal', { sourceInterval: [6688, 6692] }, '>='],
				['terminal', { sourceInterval: [6695, 6698] }, '<'],
				['terminal', { sourceInterval: [6701, 6704] }, '>']
			]
		],
		sumOp: [
			'define',
			{ sourceInterval: [6707, 6724] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6715, 6724] },
				['terminal', { sourceInterval: [6715, 6718] }, '+'],
				['terminal', { sourceInterval: [6721, 6724] }, '-']
			]
		],
		productOp: [
			'define',
			{ sourceInterval: [6727, 6754] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6739, 6754] },
				['terminal', { sourceInterval: [6739, 6742] }, '*'],
				['terminal', { sourceInterval: [6745, 6748] }, '/'],
				['terminal', { sourceInterval: [6751, 6754] }, '%']
			]
		],
		keyword: [
			'define',
			{ sourceInterval: [6758, 6969] },
			null,
			[],
			[
				'alt',
				{ sourceInterval: [6768, 6969] },
				['app', { sourceInterval: [6768, 6773] }, 'rule_', []],
				['app', { sourceInterval: [6776, 6780] }, 'now_', []],
				['app', { sourceInterval: [6783, 6786] }, 'on_', []],
				['app', { sourceInterval: [6789, 6792] }, 'if_', []],
				['app', { sourceInterval: [6795, 6801] }, 'elsif_', []],
				['app', { sourceInterval: [6804, 6809] }, 'else_', []],
				['app', { sourceInterval: [6812, 6816] }, 'end_', []],
				['app', { sourceInterval: [6819, 6822] }, 'do_', []],
				['app', { sourceInterval: [6825, 6830] }, 'then_', []],
				['app', { sourceInterval: [6833, 6837] }, 'not_', []],
				['app', { sourceInterval: [6840, 6844] }, 'and_', []],
				['app', { sourceInterval: [6847, 6850] }, 'or_', []],
				['app', { sourceInterval: [6863, 6874] }, 'supervised_', []],
				['app', { sourceInterval: [6877, 6884] }, 'return_', []],
				['app', { sourceInterval: [6887, 6892] }, 'true_', []],
				['app', { sourceInterval: [6895, 6901] }, 'false_', []],
				['app', { sourceInterval: [6904, 6908] }, 'nil_', []],
				['app', { sourceInterval: [6911, 6915] }, 'for_', []],
				['app', { sourceInterval: [6918, 6921] }, 'in_', []],
				['app', { sourceInterval: [6924, 6930] }, 'begin_', []],
				['app', { sourceInterval: [6933, 6940] }, 'rescue_', []],
				['app', { sourceInterval: [6943, 6949] }, 'retry_', []],
				['app', { sourceInterval: [6962, 6969] }, 'unless_', []]
			]
		],
		rule_: [
			'define',
			{ sourceInterval: [6972, 6994] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [6980, 6994] },
				['terminal', { sourceInterval: [6980, 6986] }, 'rule'],
				[
					'not',
					{ sourceInterval: [6987, 6994] },
					['app', { sourceInterval: [6988, 6994] }, 'idChar', []]
				]
			]
		],
		now_: [
			'define',
			{ sourceInterval: [6997, 7017] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7004, 7017] },
				['terminal', { sourceInterval: [7004, 7009] }, 'now'],
				[
					'not',
					{ sourceInterval: [7010, 7017] },
					['app', { sourceInterval: [7011, 7017] }, 'idChar', []]
				]
			]
		],
		on_: [
			'define',
			{ sourceInterval: [7020, 7038] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7026, 7038] },
				['terminal', { sourceInterval: [7026, 7030] }, 'on'],
				[
					'not',
					{ sourceInterval: [7031, 7038] },
					['app', { sourceInterval: [7032, 7038] }, 'idChar', []]
				]
			]
		],
		if_: [
			'define',
			{ sourceInterval: [7041, 7059] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7047, 7059] },
				['terminal', { sourceInterval: [7047, 7051] }, 'if'],
				[
					'not',
					{ sourceInterval: [7052, 7059] },
					['app', { sourceInterval: [7053, 7059] }, 'idChar', []]
				]
			]
		],
		unless_: [
			'define',
			{ sourceInterval: [7062, 7088] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7072, 7088] },
				['terminal', { sourceInterval: [7072, 7080] }, 'unless'],
				[
					'not',
					{ sourceInterval: [7081, 7088] },
					['app', { sourceInterval: [7082, 7088] }, 'idChar', []]
				]
			]
		],
		elsif_: [
			'define',
			{ sourceInterval: [7091, 7115] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7100, 7115] },
				['terminal', { sourceInterval: [7100, 7107] }, 'elsif'],
				[
					'not',
					{ sourceInterval: [7108, 7115] },
					['app', { sourceInterval: [7109, 7115] }, 'idChar', []]
				]
			]
		],
		else_: [
			'define',
			{ sourceInterval: [7118, 7140] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7126, 7140] },
				['terminal', { sourceInterval: [7126, 7132] }, 'else'],
				[
					'not',
					{ sourceInterval: [7133, 7140] },
					['app', { sourceInterval: [7134, 7140] }, 'idChar', []]
				]
			]
		],
		end_: [
			'define',
			{ sourceInterval: [7143, 7163] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7150, 7163] },
				['terminal', { sourceInterval: [7150, 7155] }, 'end'],
				[
					'not',
					{ sourceInterval: [7156, 7163] },
					['app', { sourceInterval: [7157, 7163] }, 'idChar', []]
				]
			]
		],
		do_: [
			'define',
			{ sourceInterval: [7166, 7184] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7172, 7184] },
				['terminal', { sourceInterval: [7172, 7176] }, 'do'],
				[
					'not',
					{ sourceInterval: [7177, 7184] },
					['app', { sourceInterval: [7178, 7184] }, 'idChar', []]
				]
			]
		],
		then_: [
			'define',
			{ sourceInterval: [7187, 7209] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7195, 7209] },
				['terminal', { sourceInterval: [7195, 7201] }, 'then'],
				[
					'not',
					{ sourceInterval: [7202, 7209] },
					['app', { sourceInterval: [7203, 7209] }, 'idChar', []]
				]
			]
		],
		not_: [
			'define',
			{ sourceInterval: [7212, 7232] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7219, 7232] },
				['terminal', { sourceInterval: [7219, 7224] }, 'not'],
				[
					'not',
					{ sourceInterval: [7225, 7232] },
					['app', { sourceInterval: [7226, 7232] }, 'idChar', []]
				]
			]
		],
		and_: [
			'define',
			{ sourceInterval: [7235, 7255] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7242, 7255] },
				['terminal', { sourceInterval: [7242, 7247] }, 'and'],
				[
					'not',
					{ sourceInterval: [7248, 7255] },
					['app', { sourceInterval: [7249, 7255] }, 'idChar', []]
				]
			]
		],
		or_: [
			'define',
			{ sourceInterval: [7258, 7276] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7264, 7276] },
				['terminal', { sourceInterval: [7264, 7268] }, 'or'],
				[
					'not',
					{ sourceInterval: [7269, 7276] },
					['app', { sourceInterval: [7270, 7276] }, 'idChar', []]
				]
			]
		],
		supervised_: [
			'define',
			{ sourceInterval: [7279, 7313] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7293, 7313] },
				['terminal', { sourceInterval: [7293, 7305] }, 'supervised'],
				[
					'not',
					{ sourceInterval: [7306, 7313] },
					['app', { sourceInterval: [7307, 7313] }, 'idChar', []]
				]
			]
		],
		return_: [
			'define',
			{ sourceInterval: [7316, 7342] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7326, 7342] },
				['terminal', { sourceInterval: [7326, 7334] }, 'return'],
				[
					'not',
					{ sourceInterval: [7335, 7342] },
					['app', { sourceInterval: [7336, 7342] }, 'idChar', []]
				]
			]
		],
		true_: [
			'define',
			{ sourceInterval: [7345, 7367] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7353, 7367] },
				['terminal', { sourceInterval: [7353, 7359] }, 'true'],
				[
					'not',
					{ sourceInterval: [7360, 7367] },
					['app', { sourceInterval: [7361, 7367] }, 'idChar', []]
				]
			]
		],
		false_: [
			'define',
			{ sourceInterval: [7370, 7394] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7379, 7394] },
				['terminal', { sourceInterval: [7379, 7386] }, 'false'],
				[
					'not',
					{ sourceInterval: [7387, 7394] },
					['app', { sourceInterval: [7388, 7394] }, 'idChar', []]
				]
			]
		],
		nil_: [
			'define',
			{ sourceInterval: [7397, 7417] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7404, 7417] },
				['terminal', { sourceInterval: [7404, 7409] }, 'nil'],
				[
					'not',
					{ sourceInterval: [7410, 7417] },
					['app', { sourceInterval: [7411, 7417] }, 'idChar', []]
				]
			]
		],
		for_: [
			'define',
			{ sourceInterval: [7420, 7440] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7427, 7440] },
				['terminal', { sourceInterval: [7427, 7432] }, 'for'],
				[
					'not',
					{ sourceInterval: [7433, 7440] },
					['app', { sourceInterval: [7434, 7440] }, 'idChar', []]
				]
			]
		],
		in_: [
			'define',
			{ sourceInterval: [7443, 7461] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7449, 7461] },
				['terminal', { sourceInterval: [7449, 7453] }, 'in'],
				[
					'not',
					{ sourceInterval: [7454, 7461] },
					['app', { sourceInterval: [7455, 7461] }, 'idChar', []]
				]
			]
		],
		begin_: [
			'define',
			{ sourceInterval: [7464, 7488] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7473, 7488] },
				['terminal', { sourceInterval: [7473, 7480] }, 'begin'],
				[
					'not',
					{ sourceInterval: [7481, 7488] },
					['app', { sourceInterval: [7482, 7488] }, 'idChar', []]
				]
			]
		],
		rescue_: [
			'define',
			{ sourceInterval: [7491, 7517] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7501, 7517] },
				['terminal', { sourceInterval: [7501, 7509] }, 'rescue'],
				[
					'not',
					{ sourceInterval: [7510, 7517] },
					['app', { sourceInterval: [7511, 7517] }, 'idChar', []]
				]
			]
		],
		retry_: [
			'define',
			{ sourceInterval: [7520, 7544] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7529, 7544] },
				['terminal', { sourceInterval: [7529, 7536] }, 'retry'],
				[
					'not',
					{ sourceInterval: [7537, 7544] },
					['app', { sourceInterval: [7538, 7544] }, 'idChar', []]
				]
			]
		],
		each_: [
			'define',
			{ sourceInterval: [7547, 7569] },
			null,
			[],
			[
				'seq',
				{ sourceInterval: [7555, 7569] },
				['terminal', { sourceInterval: [7555, 7561] }, 'each'],
				[
					'not',
					{ sourceInterval: [7562, 7569] },
					['app', { sourceInterval: [7563, 7569] }, 'idChar', []]
				]
			]
		]
	}
]);
export default result;
