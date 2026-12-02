import { test } from "node:test";
import assert from "node:assert/strict";
import { authBrandContext, resellerBrandLogin } from "../src/context/auth-brand-routing.js";

test("authentication paths follow the router casing and trailing slash behavior", () => {
  for (const path of ["/login/", "/LOGIN", "/Reseller/Login/", "/Accept-Invitation/"]) {
    assert.equal(authBrandContext(path,"fleet.example.com").host,"fleet.example.com");
  }
  assert.equal(authBrandContext("/LOGIN","127.0.0.1").host,null);
  assert.equal(authBrandContext("/platform/login/","fleet.example.com").host,null);
  assert.equal(authBrandContext("/login/extra","fleet.example.com").publicRoute,false);
});

test("branded routes retain strict reseller slug syntax", () => {
  assert.equal(authBrandContext("/R/tracknova/Activate-Admin/","localhost").slug,"tracknova");
  for (const slug of ["TrackNova","bad_slug","?".repeat(81)]) {
    assert.equal(authBrandContext(`/r/${slug}/login`,"localhost").invalid,true);
  }
  assert.equal(resellerBrandLogin("tracknova"),"/r/tracknova/reseller/login");
  assert.equal(resellerBrandLogin(),"/reseller/login");
});
