import {describe,expect,it} from "vitest";
import {pages,pageChoices,isPublicPagePath} from "./marketing-pages";
describe("Marketing page selection",()=>{
 it("includes the familiar public pages",()=>{expect(pages.find(p=>p.path==="/")?.label).toBe("Homepage");expect(pages.find(p=>p.path==="/pricing")?.label).toBe("Pricing");expect(pages.find(p=>p.path==="/blog")?.label).toBe("Blog")});
 it("includes custom saved routes only once",()=>expect(pageChoices(["/blog","/features","/features"]).filter(p=>p.path==="/features")).toHaveLength(1));
 it("rejects non-public paths",()=>{expect(isPublicPagePath("/use-cases/handover")).toBe(true);for(const p of ["","blog","//other","/app","/api/admin","/blog?q=1","/abc#test","https://vimbre.com","/bad path"])expect(isPublicPagePath(p)).toBe(false)});
});
