---
title: "Highlighting: every language"
navTitle: "Code highlighting languages"
description: "Find the language name to use in a Markdown code block."
wordSearch: false
---
Find the word to put after the opening three backticks in a Markdown code block. For JavaScript, `js` and `javascript` both work.

With `markdown: { highlight: true }`, ssqch highlights the block using the grammar that word names ([Markdown](markdown.md), "Syntax highlighting"). These are the grammars ssqch has, with every word a fence can use for each: a file extension, the language's name, or another highlighter's name for it (`jsx`, `golang`, `postgres`). Case doesn't matter, so `JSON` is `json`.

A word that isn't here is plain text, and the build warns once, naming the first page that has it. To highlight it anyway, name a grammar from this list for it in `markdown.highlight.languages` (`{ caddyfile: "nginx" }`, for a language close enough), give it a `.sublime-syntax` file, or write a highlighter of your own ([Markdown](markdown.md), "Your own languages"). `text`, `txt`, `plain` and `plaintext` are plain on purpose, and don't warn.

Each line is a language, then its words:

```text
ActionScript: actionscript, as
Ada: ada, adb, ads, gpr
Apache Conf: apacheconf, envvars, htaccess, htgroups, htpasswd
AppleScript: applescript
AsciiDoc (Asciidoctor): ad, adoc, asciidoc
ASP: asa
Authorized Keys: authorized_keys, authorized_keys2, pub
AWK: awk
Batch File: bat, cmd
BibTeX: bib, bibtex
Bourne Again Shell (bash): ash, bash, console, ebuild, eclass, pkgbuild, sh, sh-session, shell, shell-session, shellscript, shellsession, terminal, zsh
C: c
C#: c#, cs, csharp, csx
C++: c++, cc, cp, cpp, cxx, h++, hh, hpp, hxx, inl, ipp
Cabal: cabal
camlp4: camlp4
CFML: cfc, cfm, cfml
ChordPro (ssqch's own, for directives, chords and comments): cho, chordpro
Clojure: clj, cljc, cljs, clojure, edn
CMake: cmake, cmakelists.txt
CMake C Header: h.in
CMake C++ Header: h++.in, hh.in, hpp.in, hxx.in
CMakeCache: cmakecache, cmakecache.txt
CoffeeScript: cakefile, coffee, coffee.erb, coffeescript, cson
Command Help: cmd-help, help
CpuInfo: cpuinfo
Crontab: cron.d, crontab, tab
Crystal: cr, crystal
CSS: css, css.erb, css.liquid
D: d, di
Dart: dart
debsources: debsources, sources.list
Diff: diff, patch
Dockerfile: docker, dockerfile
DotENV: dotenv, env, env.example, env.sample, env.template
Edge (ssqch's own, the tags over highlighted HTML): edge, edgejs
EJS (ssqch's own): ejs
Elixir: elixir, ex, exs
Elm: elm
Email: email, eml, mboxz, mbx, msg
Erlang: emakefile, erl, erlang, escript, hrl
F#: f#, fsi, fsx
Fish: fish
Fortran (Fixed Form): f, f77, for, fpp
Fortran (Modern): f03, f08, f90, f95
Fortran Namelist: namelist
fstab: crypttab, fstab, mtab
GDScript (Godot Engine): gd
Git Attributes: attributes, gitattributes
Git Commit: commit_editmsg, merge_msg, tag_editmsg
Git Config: gitconfig
Git Ignore: exclude, gitignore
Git Log: gitlog
Git Mailmap: mailmap
Git Rebase Todo: git-rebase-todo
GLSL: comp, frag, fs, fsh, fshader, fsharp, geom, glsl, gs, gsh, gshader, mesh, rahit, rcall, rchit, rgen, rint, rmiss, task, tesc, tese, vert, vs, vsh, vshader
gnuplot: gnu, gnuplot, gp, gpl, plot, plt
Go: go, golang
Gomod: go.mod, go.work, gomod
Gosum: go.sum, gosum
GraphQL: gql, graphql, graphqls
Graphviz (DOT): dot, gv
Groff/troff: 1, 2, 3, 4, 5, 6, 7, 8, 9, groff, groff/troff, troff
Groovy: gradle, groovy, gvy, jenkinsfile
group: group
Handlebars and Mustache (ssqch's own): handlebars, hbs, mustache
Haskell: haskell, hs
Highlight non-printables: show-nonprintable
HTML: htm, html, shtml, xhtml
HTML (ASP): asp
HTML (EEx): html.eex, html.leex
HTML (Erlang): yaws
HTML (Jinja2): htm.j2, html.j2, xhtml.j2, xml.j2
HTML (Rails): erb, html.erb, rails, rhtml
HTML (Tcl): adp
HTML (Twig): html.twig, twig
HTTP Request and Response: http
Idris: idr, idris
INI: cfg, desktop, hgrc, inf, ini, lng, reg, url
Java: bsh, java
Java Properties: properties
Java Server Page (JSP): jsp
JavaScript: cjs, htc, javascript, js, mjs
JavaScript (Rails): js.erb
Jinja2: j2, jinja, jinja2, njk, nunjucks
JQ: jq
JSON: ipynb, json, json5, jsonc, jsonl, ndjson, pipfile.lock, sublime-build, sublime-color-scheme, sublime-commands, sublime-completions, sublime-keymap, sublime-macro, sublime-menu, sublime-mousemap, sublime-project, sublime-settings, sublime-theme
jsonnet: jsonnet, libjsonnet, libsonnet
Julia: jl, julia
Known Hosts: known_hosts, known_hosts.old
Kotlin: kotlin, kt, kts
LaTeX: latex, ltx, tex
Lean 4: lean
Less: css.less, less
Liquid (ssqch's own): liquid
Lisp: cl, clisp, el, fasl, l, lisp, lsp, mud, scm, sld, ss
Literate Haskell: lhs
LiveScript: livescript, ls, ls.erb, slakefile
LLVM: ll, llvm
log: log
Lua: lua
Makefile: gnumakefile, mak, make, makefile, makefile.am, makefile.in, mk, ocamlmakefile
Manpage: man, manpage
Markdown: markdn, markdown, md, mdown, mdx
MATLAB: matlab
MediaWiki: mediawiki, wiki, wikipedia
MemInfo: meminfo
MultiMarkdown: multimarkdown
NAnt Build File: build
nginx: conf, conf.erb, fastcgi_params, mime.types, nginx, nginx.conf, scgi_params, uwsgi_params
Nim: nim, nimble, nims
Ninja: ninja
Nix: nix
NSIS: bnsh, bnsi, nsdinc, nsh, nsi, nsis
Objective-C: h, m, objc, objective-c
Objective-C++: mm, objective-c++
OCaml: ml, mli, ocaml
OCamllex: mll, ocamllex
OCamlyacc: mly, ocamlyacc
Odin: odin
orgmode: org, orgmode
Pascal: dpr, p, pas, pascal
passwd: passwd
Perl: pc, perl, pl, pm, pmc, pod, t
PHP: php, php3, php4, php5, php7, phps, phpt, phtml
PowerShell (from Sublime Text's PowerShell package): posh, powershell, ps, ps1, psd1, psm1, pwsh
Protocol Buffer: proto, protobuf, protodevel
Protocol Buffer (TEXT): pb.txt, pbtxt, proto.text, prototxt, textpb, textproto
Puppet: epp, pp, puppet
PureScript: purescript, purs
Python: bazel, bzl, cpy, gyp, gypi, pxd, pxd.in, pxi, pxi.in, py, py3, pyi, python, pyw, pyx, pyx.in, rpy, sconscript, sconstruct, snakefile, vpy, wscript
QML: qml, qmlproject
R: r, rprofile
Racket: racket, rkt
Rd (R Documentation): rd
Rego: rego
Regular Expression: re
Requirements.txt: pip, requirements.in, requirements.txt
resolv: resolv, resolv.conf
reStructuredText: rest, restructuredtext, rst
Robot Framework: resource, robot
Ruby: appfile, appraisals, berksfile, brewfile, capfile, cgi, cheffile, config.ru, deliverfile, fastfile, fcgi, gemfile, gemspec, guardfile, irbrc, jbuilder, podfile, podspec, prawn, rabl, rake, rakefile, rantfile, rb, rbx, rjs, ruby, ruby.rail, scanfile, simplecov, snapfile, thor, thorfile, vagrantfile
Ruby Haml: haml
Ruby on Rails: builder, rxml
Ruby Slim: skim, slim
Rust: rs, rust
Sass: sass
Scala: sbt, sc, scala
SCSS: scss
Separated Values: csv
SML: cm, sig, sml
Solidity: sol, solidity
SQL: ddl, dml, mysql, pgsql, postgres, postgresql, sql
SQL (Rails): erbsql, sql.erb
SSH Config: ssh_config
SSHD Config: sshd_config
Strace: strace
Stylus: styl, stylus
Svelte: svelte, svlt
Swift: swift
syslog: syslog
SystemVerilog: sv, svh, systemverilog, vh
Tab Separated Values: tsv
Tcl: tcl
Terraform: hcl, terraform, tf, tfvars
TeX: cls, sty
Textile: textile
Todo.txt: done.txt, todo.txt
TOML: cargo.lock, gopkg.lock, pdm.lock, pipfile, poetry.lock, tml, toml, uv.lock
TypeScript: cts, mts, ts, typescript
TypeScriptReact: javascriptreact, jsx, tsx, typescriptreact
Typst: typ, typst
varlink: varlink
Verilog: v, verilog
VHDL: vhd, vhdl, vho, vht
VimL: _exrc, _gvimrc, _vimrc, gvimrc, vim, viml, vimrc
Vue Component: vue
Vyper: vy, vyper
WGSL: wgsl
x86_64 Assembly: asm, inc, mac, nasm, yasm
XML: dtml, opml, rng, rss, svg, tld, xaml, xml, xsd, xslt
YAML: sublime-syntax, yaml, yml
Zig: zig, zon
```
