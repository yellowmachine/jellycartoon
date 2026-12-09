---
title: Pizca, el lenguaje de las reglas (#711)
description: La gramática de Pizca (pizca.ohm, con Ohm), cómo se lee hasta su árbol y qué se comprueba después.
---

Pizca es el lenguaje en que la IA escribe las **reglas** («cuando llegue a casa, si no suena nada,
pon mi música») y las **órdenes** de una vez («avísame de las citas de esta semana»). Se parece a Ruby
y sus nombres van en inglés, como en los lenguajes de programación. Lo que la regla dice o avisa
(textos, sitios, frases) va en el idioma de la familia. Seilide lo lee, lo comprueba y lo guarda como
árbol. Si algo no está bien, devuelve un `PizcaError` con línea, columna y motivo, y ese mensaje se le
pasa a la IA para que lo escriba otra vez.

Hay **una sola gramática** para las tres formas en que aparece:

| Forma                | Empieza por        | Para qué                                                         | Regla de inicio |
| -------------------- | ------------------ | ---------------------------------------------------------------- | --------------- |
| Regla                | `rule … do … end`  | Se guarda y se comprueba cada vez que pasa su `on`               | `Rule`          |
| Orden                | `now do … end`     | Se hace una vez (voz, chat), con variables, colecciones y bucles | `Order`         |
| Pasos de un `expand` | sentencias sueltas | Lo que escribe la IA cuando una regla llega a su `expand`        | `Steps`         |

## De texto a árbol: las pasadas

```text
texto ──Ohm (pizca.ohm)──▶ árbol sintáctico ──checkRule──▶ Stmt[] ──lower()──▶ RuleNode[]   (regla, pasos)
                           (syntax.ts)       └─OrderRead─▶ Order ──checkOrder(manifest)──▶ runOrder()   (orden)
```

1. **Sintaxis** (`nube/src/lib/pizca/pizca.ohm`, leída en `syntax.ts`). La gramática es un PEG
   escrito para [Ohm](https://ohmjs.org) (`ohm-js`, versión fija en `package.json`). Una operación
   semántica (`syn`) convierte el árbol concreto de Ohm en un **árbol sintáctico propio**: `SStmt`
   y `SExpr`, con el desplazamiento donde empieza cada pieza. Aquí no se sabe qué disparadores,
   acciones o colecciones existen: solo la forma.
2. **Comprobación**, según la forma:
   - **Regla y pasos** (`checkRule`, en `parse.ts`). Mira los nombres de disparadores,
     condiciones y acciones, y las claves de cada uno con su tipo (tablas de `shape.ts`). También
     comprueba que una respuesta se haya preguntado antes, que haya un solo `on`, que `retry` vaya
     primero en el `rescue`, etc. Los argumentos de una regla son **datos**: un valor que no sea
     literal (texto, número, símbolo, lista, hash, `true`/`false`/`nil`) es un error.
   - **Orden** (`OrderRead`, en `now.ts`). Convierte el árbol sintáctico en el AST de las órdenes
     (`NowStmt` y `Expr`). Después, `checkOrder(order, manifest)` lo comprueba contra el manifiesto
     del anfitrión (`manifest.ts`; el de Seilide está en `server/pizca-seilide.ts`).
3. **Aplanado de las reglas.** `lower()` numera las sentencias en el orden escrito (`p1`, `p2`…) y
   las enlaza por `next`, `then`/`else` (los `if`) y `body`/`rescue` (los `begin`). Eso es lo que
   se guarda (#710).

Los `#{…}` de los textos entre comillas dobles se guardan tal cual en la sintaxis. Una orden los lee
después como expresión, con la regla de inicio `ExprOnly`, y mueve sus posiciones al sitio del texto.

### Ejemplo: una regla y su árbol

```ruby
rule do
  on place("casa", moment: :arrive)
  if not home_playing(:any), said: "si no suena nada en casa"
    music_home(said: "sigo con tu música en toda la casa")
  else
    notify("Ya hay algo puesto")
  end
  if night
    switch_plug(name: "Lámpara salón", on: true, minutes: 30)
  end
end
```

`when` = `{ kind: "lugar", words: ["casa"], place: "llega", minutesBefore: 0, time: null }`, y los
nodos:

| id   | qué                         | sigue                    |
| ---- | --------------------------- | ------------------------ |
| `p1` | `if not home_playing(:any)` | `then: p2`, `else: p3`   |
| `p2` | `music_home`                | `next: p4`               |
| `p3` | `notify`                    | `next: p4`               |
| `p4` | `if night`                  | `then: p5`, `else: null` |
| `p5` | `switch_plug`               | `next: null`             |

En el árbol los nombres están en castellano (`lugar`, `llega`, `avisar`, `enchufe`). Pizca los
escribe en inglés, y las tablas `*_NAMES` de `shape.ts` los traducen en los dos sentidos.

### Ejemplo: una orden y su AST

```ruby
now do
  citas = events(days: 7)
  return "Tienes #{citas.count}"
end
```

```text
let citas = call events(kw: { days: lit 7 })
return str [ "Tienes ", field(var citas).count ]
```

## La gramática

Este es el archivo `nube/src/lib/pizca/pizca.ohm` tal cual. Una prueba (`syntax.test.ts`)
comprueba que el bloque de abajo es idéntico al archivo.

Cómo leerlo:

- **Reglas sintácticas y léxicas.** Las que empiezan por mayúscula (`Stmt`, `Expr`) son
  sintácticas: Ohm salta los espacios (`space`) entre sus piezas. Las que empiezan por minúscula
  (`str`, `name`) son léxicas: carácter a carácter. `space` está redefinida sin el salto de línea,
  porque en Pizca el salto de línea termina la sentencia.
- **Elección ordenada.** `a | b` prueba `a` y, si falla, `b`. Gana la primera que encaja.
- **Sin consumir.** `~x` sigue solo si no viene `x`; `&x`, solo si viene, y ninguno de los dos
  consume texto.
- **Casos con nombre.** `-- nombre` da nombre a cada alternativa (`Block_do`, `Block_brace`), y
  así cada una tiene su acción en `syntax.ts`.
- **Descripciones.** `(a name)` es lo que dice un error cuando esperaba esa regla.

```text
// Pizca (#711): the one grammar of its rules (`rule … do … end`), its orders (`now do … end`) and
// what an `expand` writes (statements alone). Syntax only: which names exist (triggers, actions,
// a host's collections), which keys each takes and of what kind, is checked after, on the tree
// (checkRule in rule.ts, checkOrder in now.ts), where the message can say what to write instead.
//
// Lines matter: a statement ends at the end of its line or at `;`. Inside (…), […] and a hash
// {…} they do not. Spaces, tabs and `# comments` are skipped between tokens.
//
// Generated into pizca.ohm-bundle.js by `bun run pizca:grammar`.

Pizca {
  // ── Where a text starts ────────────────────────────────────────────────────────────────────

  // `rule once: true do … end`: its keys (once, template, understood, why_not), then its steps.
  Rule = sep* rule_ RuleKeys Block sep*
  RuleKeys = (NonemptyListOf<BareArg_key, argSep> ","?)?

  // `now understood: "…", why_not: "…" do … end`.
  Order = sep* now_ NowKey* Block sep*
  NowKey = label str ","?

  // What an `expand` writes when it is reached: statements alone.
  Steps = Body

  // What goes inside `"…#{…}…"`.
  ExprOnly = Expr

  // ── Statements ─────────────────────────────────────────────────────────────────────────────

  Block = do_ Body end_  -- do
        | "{" Body "}"   -- brace

  Body = sep* ListOf<Stmt, Seps> sep*

  Seps = sep+

  Stmt = On
       | If
       | Unless
       | Begin
       | Supervised
       | For
       | Modified
       | Return
       | Retry
       | Assign
       | Command
       | ExprStmt

  // `return "No hay citas" if citas.empty?`, `notify "…" unless x` (#743): an `if` of one step.
  Modified = (Return | Assign | Command | ExprStmt) (if_ | unless_) Expr

  // `unless c … else … end` (#743): an `if not c`.
  Unless = unless_ Expr then_? Body (else_ Body)? end_

  // `on place("casa", moment: :arrive)`, or without brackets.
  On = on_ (Call | Command)

  // `if c and d, said: "…" … elsif … else … end`, or with braces. `said:` is a rule's.
  If = if_ IfRest
  IfRest = Expr Said? "{" Body "}" BraceTail?  -- brace
         | Expr Said? then_? Body EndTail       -- end
  BraceTail = elsif_ IfRest                     -- elsif
            | else_ Said? "{" Body "}"          -- else
  EndTail = elsif_ IfRest                       -- elsif
          | Else? end_                          -- end
  Else = else_ Said? Body
  Said = "," label str

  // `begin said: "…" … rescue :offline, on_failure: :continue  retry 2, wait: 10 … end`.
  // Its `rescue` is checked after: a rule needs one, an order has no `begin`.
  Begin = begin_ BeginSaid? Body Rescue? end_
  BeginSaid = label str
  Rescue = rescue_ BareArgs Body

  // `retry 2, wait: 10`: first in a `rescue` (the check says so elsewhere).
  Retry = retry_ BareArgs

  Supervised = supervised_ Block

  // `for c in citas do … end`.
  For = for_ ident in_ Expr do_? Body end_

  Return = return_ Expr

  // `x = …`, `c.reminder = …`; `x = ask "…", as: :yes_no` too.
  Assign = Postfix assign (BareCall | Expr)

  // `notify "Hecho", to: :home`, `music_home`: a name and its arguments to the end of the line.
  Command = ident ~"(" ~"." BareArgs ~goesOn
  BareCall = ident ~"(" ~"." ~"-" NonemptyListOf<BareArg, argSep> ","? ~goesOn

  ExprStmt = Expr

  // Arguments without brackets: the comma may be left out before a `key:`.
  BareArgs = (~"-" NonemptyListOf<BareArg, argSep> ","?)?
  BareArg = label Expr  -- key
          | Expr        -- value
  argSep = ","
         | &label

  // ── Expressions, from the loosest ──────────────────────────────────────────────────────────

  // `a ? b : c` (#743), as an `if` that gives a value.
  Expr = Or ("?" Expr ":" Expr)?
  Or = And (orOp And)*
  And = Not (and_ Not)*
  Not = not_ Not  -- not
      | Compare
  Compare = Sum (compareOp Sum)?
  Sum = Product (sumOp Product)*
  Product = Unary (productOp Unary)*
  // `-n` (#744), as in `sort_by { |_, n| -n }`: read as `-1 * n`.
  Unary = "-" ~digit Postfix  -- neg
        | Postfix

  // `.field`, `.method(…)`, `.method { |x| … }`; `do |x| … end` only after `each`; `x[…]`
  // (#744): a hash's value by its key, a list's item by its place.
  Postfix = Primary PostOp*
  PostOp = "." each_ CallArgs? (BraceBlock | DoBlock)  -- each
         | "." name CallArgs? BraceBlock?               -- dot
         | "&." name CallArgs? BraceBlock?              -- safe
         | "[" nl* Expr nl* "]"                         -- index

  BraceBlock = "{" BlockParam? Body "}"
  DoBlock = do_ BlockParam? Body end_
  // `|x|`, or `|k, v|` over a hash's pairs (#744).
  BlockParam = "|" ident ("," ident)? "|"

  Primary = "(" Expr ")"  -- paren
          | List
          | Hash
          | If
          | number
          | symbol
          | str
          | true_
          | false_
          | nil_
          | dateToday
          | timeNow
          | Call
          | ident

  Call = ident CallArgs

  // Inside brackets, lines do not matter; a comma may close the list.
  CallArgs = "(" nl* ListOf<Arg, callSep> (nl* ",")? nl* ")"
  callSep = (nl | space)* ("," | &label) (nl | space)*
  // `map(&:title)` (#744): Ruby's `{ |x| x.title }`.
  Arg = label nl* Expr  -- key
      | "&" symbol      -- pass
      | Expr            -- value

  List = "[" nl* ListOf<Expr, listSep> (nl* ",")? nl* "]"
  listSep = (nl | space)* "," (nl | space)*

  Hash = "{" nl* ListOf<Pair, callSep> (nl* ",")? nl* "}"
  Pair = label nl* Expr

  // ── Tokens ─────────────────────────────────────────────────────────────────────────────────

  space := " " | "\t" | "\r" | comment
  comment = "#" (~"\n" any)*
  nl = "\n"
  sep = "\n" | ";"

  // A statement that goes on (`x.y`, `x + 1`): not a command. Said as «not», so what it would
  // have expected is not among what an error says was expected.
  goesOn = (" " | "\t" | "\r" | comment)* ~(sep | "}" | end_ | else_ | elsif_ | rescue_ | if_ | unless_ | end) any

  idStart = "a".."z" | "_"
  idChar = "a".."z" | "0".."9" | "_" | "?"
  // `empty?`, as Ruby names what asks yes or no.
  name (a name) = idStart ("a".."z" | "0".."9" | "_")* "?"?
  ident (a name) = ~keyword name ~(":" ~":")
  // `key:`, not `key ::x`.
  label (a `key:`) = name ":" ~":"
  symbol (a :symbol) = ":" idStart ("a".."z" | "0".."9" | "_")*
  number (a number) = "-"? digit+ ("." digit+)?

  str (a quoted string) = dq | sq
  dq = "\"" dqChar* "\""
  dqChar = interp | escape | ~("\"" | "\n") any
  // `#{…}`, kept as written: an order reads it as an expression after.
  interp = "#{" interpChar* "}"
  interpChar = "{" interpChar* "}"  -- nested
             | "\"" (~("\"" | "\n") any)* "\""  -- dq
             | "'" (~("'" | "\n") any)* "'"  -- sq
             | ~("}" | "\n") any  -- char
  sq = "'" sqChar* "'"
  sqChar = escape | ~("'" | "\n") any
  escape = "\\" ~"\n" any

  // Ruby's `Date.today`: the same as `today` (with `Time`, the only capitals Pizca reads); Rails'
  // `Date.tomorrow` and `Date.yesterday`, `today.tomorrow` and `today.yesterday` (#742).
  dateToday = "Date." ("today" | "tomorrow" | "yesterday") ~idChar
  // Rails' `Time.current` (or Ruby's `Time.now`): the moment the order runs (#742).
  timeNow = ("Time.current" | "Time.now") ~idChar

  assign = "=" ~"="
  orOp = or_ | "||"
  compareOp = "==" | "!=" | "<=" | ">=" | "<" | ">"
  sumOp = "+" | "-"
  productOp = "*" | "/" | "%"

  keyword = rule_ | now_ | on_ | if_ | elsif_ | else_ | end_ | do_ | then_ | not_ | and_ | or_
          | supervised_ | return_ | true_ | false_ | nil_ | for_ | in_ | begin_ | rescue_ | retry_
          | unless_
  rule_ = "rule" ~idChar
  now_ = "now" ~idChar
  on_ = "on" ~idChar
  if_ = "if" ~idChar
  unless_ = "unless" ~idChar
  elsif_ = "elsif" ~idChar
  else_ = "else" ~idChar
  end_ = "end" ~idChar
  do_ = "do" ~idChar
  then_ = "then" ~idChar
  not_ = "not" ~idChar
  and_ = "and" ~idChar
  or_ = "or" ~idChar
  supervised_ = "supervised" ~idChar
  return_ = "return" ~idChar
  true_ = "true" ~idChar
  false_ = "false" ~idChar
  nil_ = "nil" ~idChar
  for_ = "for" ~idChar
  in_ = "in" ~idChar
  begin_ = "begin" ~idChar
  rescue_ = "rescue" ~idChar
  retry_ = "retry" ~idChar
  each_ = "each" ~idChar
}
```

### Prioridad de los operadores

De menos a más prioridad: el ternario `? :`, `or`/`||`, `and`, `not`, comparación (`==`, `!=`, `<`, `>`, `<=`, `>=`;
no se encadenan), `+`/`-`, `*`/`/`/`%`, y por último el acceso con punto (`.campo`, `.metodo(…)` y los
bloques). Una regla solo usa `and`, `not` y la comparación de una respuesta (`dias > 3`,
`tipo == "trabajo"`). `or` y la aritmética son de las órdenes.

### Momentos y duraciones (#742)

Las órdenes hacen cuentas con horas como Rails (ActiveSupport), porque las IA ya lo escriben así. La
gramática no tiene nada especial: `7.days` es un número seguido de `.days`, y `today.end_of_month`
un nombre seguido de `.end_of_month`. Lo nuevo está en los tipos (`checkOrder`) y en la ejecución
(`runOrder`).

- **Momento** (`moment`): día y hora juntos, «2026-12-09 04:00», en la hora de la familia. Lo dan
  los campos del anfitrión (`event.at`, `plug.next_at`) y `Time.current` (o `Time.now`). Tiene
  `.day`, `.time` y `.when` (como se dice en voz alta: «mañana a las 04:00»).
- **Duración**: `7.days`, `1.week`, `1.hour`, `30.minutes` (y sus singulares). Tiene `.in_minutes`
  e `.in_hours`. Escrita en un texto, «1 h 30 min».
- **Días**: `today.beginning_of_week`, `end_of_week` (de lunes a domingo), `beginning_of_month`,
  `end_of_month`, `tomorrow`, `yesterday`; también `Date.tomorrow` y `Date.yesterday`.
- **Desde ahora**: `2.hours.from_now`, `3.days.ago` (momentos).
- **Preguntas** de un día o un momento: `past?`, `future?`, `today?` (un día ha pasado cuando ha
  acabado), `monday?` … `sunday?`; y `beginning_of_day`, `end_of_day` (momentos, 00:00 y 23:59).
- **`between?(a, b)`**, con los dos extremos incluidos, en números, días, horas, momentos y
  duraciones: `c.day.between?(lunes, lunes.end_of_week)`.

| Cuenta                            | Da       | Ejemplo                                   |
| --------------------------------- | -------- | ----------------------------------------- |
| momento ± duración                | momento  | `c.at - 1.hour`, `Time.current + 3.hours` |
| momento − momento                 | duración | `c.at - Time.now > 2.hours`               |
| día ± días (`n` o `n.days`)       | día      | `today + 7.days`, `c.day + 7`             |
| día ± horas o minutos             | momento  | `today + 9.hours` (desde las 00:00)       |
| duración ± duración, × o ÷ número | duración | `1.hour + 30.minutes`, `2 * 1.hour`       |

Un momento más una duración cuenta el tiempo que pasa, así que cruza bien la medianoche y el cambio
de hora. Una hora sola («HH:MM») no se suma: se compara. Lo que no encaja (un momento más un
número, dos momentos sumados) es un error que propone `1.hour` o `30.minutes`.

Para la ejecución, `checkOrder` deja en cada expresión qué ha visto que es (`ty`: `day`, `moment`,
`duration` o `days`), y `runOrder` lo usa para sumar y para escribirla en un texto.

### Dónde depende del contexto

- **`-` delante de un número.** `NUMBER` acepta un `-` delante, pero en `Sum` se prueba antes el
  operador, así que `x-1` y `x -1` son restas y `[-1]` es un número. Un comando sin paréntesis no
  puede empezar sus argumentos por `-` (`~"-"`), para que `n -1` siga siendo una resta.
- **Comando o expresión.** `Command` es un nombre y sus argumentos hasta el fin de línea:
  `notify "Hecho"`, `music_home`. Solo vale si después no sigue nada que lo haga parte de una
  expresión (`~goesOn`). Así `x.y` o `x + 1` caen en `ExprStmt`.
- **`{` de bloque o de hash.** Detrás de una sentencia es el bloque. Como valor (detrás de
  `clave:` o `,`) es un hash. Detrás de `.metodo` es el bloque del método.
- **`do … end` como bloque**, solo detrás de `.each`. Así no se confunde con el `do` de
  `for c in xs.reverse do`.

## Lo que se acepta porque la IA lo escribe así

La gramática es más flexible de lo que haría falta. Todo esto lo escriben los modelos de vez en
cuando, y es mejor leerlo que pedir otro intento:

- llaves en lugar de `do … end`, y `then` opcional;
- argumentos sin paréntesis hasta el fin de línea;
- coma opcional antes de un `clave:`, y coma al final de las listas;
- un disparador sin su `on` (`daily(time: "08:00")`) arriba del todo;
- `else, said: "…"`, que se lee y se tira (un `else` no es un paso);
- `Date.today` como `today`, `Time.now` como `Time.current`, `||` como `or` y `for x in xs` como
  `xs.each`;
- (#743) `if` y `unless` al final de la línea (`return "No hay citas" if citas.empty?`), que son un
  `if` de un paso; con un `return` y más líneas detrás, esas líneas son su `else` (la cláusula de
  guarda de Ruby). `unless … else … end` es un `if not`. El ternario `a ? b : c` es un `if` que da
  un valor. Todo esto se traduce en `syntax.ts`, así que vale igual en reglas y en órdenes;
- (#743, solo órdenes) `&.` (nil da nil), `x || "por defecto"` (el primero que no es nil ni
  `false`, como en Ruby: entre dos `true`/`false` sigue siendo el `or` de siempre), `present?` y
  `blank?` de cualquier valor, `size` y `length` como `count`, `uniq`, y en los textos `upcase`,
  `downcase`, `capitalize`, `strip`, `start_with?` y `end_with?`;
- (#743, grupo A, solo órdenes) `puts "…"`: cada uno es una línea más de la respuesta, como la
  salida de un script, y la última línea (si es un valor) va detrás; no avisa a nadie (eso es
  `notify`). En listas, `compact`, `flat_map`, `take(n)`, `drop(n)`, `count(x)`, `max(n)` y
  `min(n)` (los n mayores o menores), `sample` (una al azar, elegida al planear), y `filter` y
  `detect` como `select` y `find`. En números, `abs`, `floor`, `ceil`, `clamp(a, b)`, `even?`,
  `odd?`, `zero?`, `positive?`, `negative?` y el resto `%` (con el signo del divisor, como Ruby).
  En textos, `split(",")` (sin nada, por espacios), `to_i` y `to_f` («12,5 €» da 12.5; sin número, 0) y `truncate(n)` de Rails (acaba en «…»).
- (#744, solo órdenes) **hashes**, como los da Ruby: `tally` (cuántos de cada uno) y `group_by { … }`
  (los de cada clave) dan un hash; `|k, v|` en sus bloques (`_` para el que no se usa); `keys`,
  `values`, `h["Ana"]` (nil si no está), `key?`, `transform_values { … }`, `to_a`, y lo de las
  listas sobre sus pares (`sort_by { |_, n| -n }`, `max_by`, `map`, `first(3)`…: una lista de
  pares, que `to_h` vuelve a hacer hash; `select` y `reject` dan un hash). Un par tiene `first`,
  `last`, `[0]` y `[1]`. Escritos en un texto, como respuesta o con `puts`, salen «Ana: 3, Luis:
  1». Las claves son valores (texto, número, día, símbolo…), nunca registros; en la ejecución
  un hash es un `Map` de JS, y `checkOrder` marca pares y listas de pares (`ty`: `pair`, `pairs`)
  para escribirlos. Además `map(&:title)` es `map { |it| it.title }`, `x[i]` el elemento de una
  lista (desde 0, `-1` el último), `-n` es `-1 * n` y `size` de un texto, sus letras. Sin hashes
  escritos a mano (`=>`), `partition` ni `zip`.

## Los mensajes de error

Los mensajes son para la IA, que tiene que entender qué cambiar. Por eso los errores de sintaxis no
salen con el texto de Ohm («expected "end", ";", "\n", a name…»): `failure()` (`syntax.ts`) mira
qué esperaba Ohm en el punto donde falló y lo convierte en una frase, por ejemplo:

- `unexpected character`, `unterminated string`;
- `a rule starts with` y `an order starts with`;
- `unexpected X after the end of the rule`;
- `missing` seguido de `end`, `}` o `)`;
- `expected` seguido de `do` o `{`, de `,` o `)`, de un valor, o del fin de línea.

Los errores de sentido (`unknown action`, `` `timer` is missing `label` ``, `` `x` has already been
asked ``…) salen de `checkRule` y `checkOrder`, con la posición de la pieza que falla.

Toda la sintaxis se lee antes de comprobar nombres. Si un texto tiene a la vez un error de sintaxis y
otro de sentido, el de sintaxis sale primero; el otro, en el siguiente intento.

## Cambiar la gramática

1. Edita `nube/src/lib/pizca/pizca.ohm`.
2. Genera el módulo con `bun run pizca:grammar` (en `nube/`). Escribe `pizca.ohm-bundle.js` y su
   `.d.ts` con los tipos de cada acción semántica. Los dos van en git, y eslint y Prettier no los
   miran.
3. Ajusta las acciones de `syntax.ts`. Ohm rechaza una acción con un número de hijos distinto del
   de su regla.
4. Copia el archivo en el bloque de esta página.

Las pruebas `syntax.test.ts`, `pizca.test.ts` y `now.test.ts` comprueban el módulo generado, esta
página, los árboles y los mensajes.

## Lo que no es gramática

- **Nombres y claves de las reglas** (`shape.ts`). Disparadores, condiciones y acciones, con sus
  claves y tipos (`TRIGGER_KEYS`, `CONDITION_FIELD`, `ACT_FIELD`, `NOTICE_KEYS`). Las palabras de
  cada lista van como símbolos (`:rain`, `:monday`) y se traducen con `VALUE_NAMES`.
- **Nombres de las órdenes** (`checkOrder`). Las colecciones, los registros, los campos y los
  efectos los pone el manifiesto del anfitrión. Pizca no conoce otros.
- **Lo que necesita un efecto** (`needs` en el manifiesto, `NeedDecl`). Un campo que sus registros
  deben tener, quizá solo con ciertos argumentos: `remind` con `:hour_before` necesita `time`.
  `manifestSaid` se lo dice a la IA junto al efecto, y `runOrder` aparta los registros que no lo
  tienen antes de planear el efecto y los devuelve en `left`, para que el anfitrión los diga con
  `lacking` e `instead` (««Análisis, lunes 21» no tiene hora: puedo avisar el día antes…»).
- **Límites.** El texto tiene como mucho 20 000 caracteres, `retry` va de 1 a `MAX_RETRY` y su
  `wait` hasta `MAX_RETRY_WAIT_S` (`rules.ts`). Una orden hace como mucho `MAX_ORDER_ASKS`
  preguntas a la IA.
