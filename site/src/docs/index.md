---
title: "SiteSquatch"
navTitle: "Introduction"
description: "See how one edit updates several pages, what a static site generator does, and when to use one."
---
<img align="right" src="../../../docs/assets/stickers/sitesquatch-head-shoulders.svg" alt="SiteSquatch, a Sasquatch with a deadpan stare" width="180">

SiteSquatch (`ssqch`) is a website builder. You write the content for each page and decide which parts of the design your pages share. SiteSquatch puts them together.

For example, suppose you want to add an About link to the menu on every page of a blog. If you copied the menu into each page, you'd have to edit every copy. That's easy enough with two posts. By post 200, you might have other plans for the weekend.

With SiteSquatch, you can put the menu in a **layout**, an HTML file that wraps around each post. Add the link to the layout once. The next time you build the blog, every post that uses that layout gets the new link.

## What is a static site generator?

A static site generator turns your writing and layouts into a folder of finished web pages. That step is the **build**. You can write your posts in Markdown, a plain text format, and run `ssqch build` to create the HTML files.

You [publish the folder](deploying.md) to a web host. When someone opens a post, the host sends them the HTML file you already built. SiteSquatch needs Node.js to build the site. The host only needs to serve the files.

## Can visitors still interact with the site?

Yes. **Static describes when the HTML is built.** Visitors can still search your posts, filter them by topic, or switch between light and dark mode. JavaScript runs in the browser to handle those interactions. You can write it yourself or use a framework like [React](plugins.md#react-components) or [Vue](plugins.md#rendering-vue-components).

## When does a static site make sense?

A blog, portfolio, or documentation site is a good fit when readers can see the same version of a page until you publish an update. You can preview that version and check its links before anyone else sees it.

What if you want readers to leave comments on a post? A new comment needs somewhere to live so the next visitor can read it. You can use a commenting service or your own server to save and display comments while SiteSquatch builds the blog.

## Try one edit

- [Build your first site](field-guide.md). Change a post's title and see it update in three places.
- [Move an existing site](trailheads.md). Find out which files you can keep and which need work.
- [Look up a command or option](../docs-reference.md). In a project with SiteSquatch installed, try `npx ssqch docs layout` to get the answer for your version.
