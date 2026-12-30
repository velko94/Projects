---

## 🟡 Portfolio (`vizitka`) Setup Steps Still to Finish / Polish

- **[VIZ-001] Private S3 bucket for `vizitka` static assets (including `assets/cv.pdf`)**
  - **Area:** `infra` / `vizitka` (`velkorizov.com`, `www.velkorizov.com`)
  - **Status:** Pending / verify configuration.
  - **Notes:** Keep static files (including `assets/cv.pdf`) in a private S3 bucket with public access blocked via ACL / Block Public Access.

- **[VIZ-002] CloudFront distribution for `vizitka` (`velkorizov.com` & `www.velkorizov.com`)**
  - **Area:** `infra` / `vizitka`
  - **Status:** Pending / verify configuration.
  - **Notes:** Configure CloudFront with the S3 origin, alternate domain names (`velkorizov.com` and `www.velkorizov.com`), a valid certificate from `us-east-1`, and `index.html` as the default root object.
