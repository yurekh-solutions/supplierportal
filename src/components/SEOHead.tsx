import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";

interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: "website" | "article";
  noindex?: boolean;
  structuredData?: object;
}

const SITE_URL = "https://ritzyardseller.com";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

/** Find a meta tag or create it in <head>. */
const ensureMeta = (attr: "name" | "property", key: string): HTMLMetaElement => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  return el;
};

const SEOHead: React.FC<SEOHeadProps> = ({
  title = "RitzYard Supplier Portal",
  description = "Apply to supply construction and industrial materials to procurement buyers through RitzYard.",
  canonicalUrl: suppliedCanonical,
  ogImage = DEFAULT_OG_IMAGE,
  ogType = "website",
  noindex = false,
  structuredData,
}) => {
  const { pathname } = useLocation();
  const canonicalUrl = noindex ? undefined : suppliedCanonical || `${SITE_URL}${pathname.replace(/\/+$/, "") || "/"}`;
  const structuredDataJson = structuredData ? JSON.stringify(structuredData).replace(/</g, "\\u003c") : "";

  useEffect(() => {
    // Title
    document.title = title;

    // Core meta tags
    ensureMeta("name", "title").setAttribute("content", title);
    ensureMeta("name", "description").setAttribute("content", description);
    document.head.querySelector('meta[name="keywords"]')?.remove();
    ensureMeta("name", "robots").setAttribute(
      "content",
      noindex
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    );

    // Canonical URL
    if (canonicalUrl) {
      let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.setAttribute("rel", "canonical");
        document.head.appendChild(canonical);
      }
      canonical.setAttribute("href", canonicalUrl);
    } else {
      document.head.querySelector('link[rel="canonical"]')?.remove();
    }

    // Open Graph
    ensureMeta("property", "og:title").setAttribute("content", title);
    ensureMeta("property", "og:description").setAttribute("content", description);
    ensureMeta("property", "og:type").setAttribute("content", ogType);
    if (ogImage) ensureMeta("property", "og:image").setAttribute("content", ogImage);
    if (canonicalUrl) ensureMeta("property", "og:url").setAttribute("content", canonicalUrl);
    else document.head.querySelector('meta[property="og:url"]')?.remove();

    // Twitter
    ensureMeta("name", "twitter:card").setAttribute("content", "summary_large_image");
    ensureMeta("name", "twitter:title").setAttribute("content", title);
    ensureMeta("name", "twitter:description").setAttribute("content", description);
    if (ogImage) ensureMeta("name", "twitter:image").setAttribute("content", ogImage);
    if (canonicalUrl) ensureMeta("name", "twitter:url").setAttribute("content", canonicalUrl);
    else document.head.querySelector('meta[name="twitter:url"]')?.remove();

    // Page-level structured data
    const existing = document.head.querySelector('script[type="application/ld+json"][data-seo="page"]');
    if (structuredDataJson) {
      const script = existing || document.createElement("script");
      if (!existing) {
        script.setAttribute("type", "application/ld+json");
        script.setAttribute("data-seo", "page");
        document.head.appendChild(script);
      }
      script.textContent = structuredDataJson;
    } else if (existing) {
      // Drop stale schema when navigating to a page without one
      existing.remove();
    }
    document.head.dataset.seoReady = pathname;
  }, [title, description, pathname, canonicalUrl, ogImage, ogType, noindex, structuredDataJson]);

  // Cleanup page schema on unmount
  useEffect(() => {
    return () => {
      document.head.querySelector('script[type="application/ld+json"][data-seo="page"]')?.remove();
    };
  }, []);

  return null;
};

export default SEOHead;
