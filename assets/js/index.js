        import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
        import { getFirestore, doc, getDoc, setDoc, serverTimestamp, getDocs, collection, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
        import {
            createSiteAnalytics,
            firebaseConfig,
            getTrackingParams,
            normalizeImageUrl,
            normalizePublicUrl,
            normalizeText,
            PUBLIC_MIRROR_DOC_ID
        } from "./public-site-utils.js?v=20261008-privacy-anchor";

        const isLocal =
            window.location.protocol === "file:" ||
            window.location.hostname === "localhost" ||
            window.location.hostname === "127.0.0.1" ||
            window.location.hostname === "";

        const app = initializeApp(firebaseConfig);
        const db = getFirestore(app);

        const { campaign, source, medium } = getTrackingParams(new URLSearchParams(window.location.search));
        const pagePath = window.location.pathname || "/";
        const pageName = pagePath.split("/").pop() || "home";
        const { logEvent, logPageViewOnce } = createSiteAnalytics({serverTimestamp,
            db,
            doc,
            setDoc,
            pagePath,
            pageName,
            isDisabled: isLocal,
            getContext: () => ({
                campaign,
                source,
                medium
            })
        });

        if (!window.location.pathname.includes("analytics.html")) {
            logPageViewOnce({
                label: document.title,
                target: pageName
            });

            document.addEventListener("click", (e) => {
                const el = e.target.closest("a, button");
                if (el && !el.closest('[data-analytics-ignore]')) {
                    const text = normalizeText(el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "");
                    const section = el.closest("section")?.id || (el.closest("header") ? "hero" : "");
                    let details = {
                        label: text,
                        elementType: el.tagName.toLowerCase(),
                        section
                    };

                    if (el.tagName === "A") {
                        const href = el.href || "#";
                        const hrefUrl = href.startsWith("http") ? new URL(href) : null;
                        details = {
                            ...details,
                            actionSubtype: "link",
                            target: text || href,
                            href,
                            outbound: hrefUrl ? hrefUrl.origin !== window.location.origin : false
                        };
                    } else if (el.tagName === "BUTTON") {
                        details = {
                            ...details,
                            actionSubtype: "button",
                            target: text || "button"
                        };
                    }
                    logEvent("click", details);
                }
            });

            document.querySelectorAll("video").forEach(video => {
                const playedTitles = new Set();

                video.addEventListener("play", () => {
                    const title = video.getAttribute("data-title") || video.querySelector("source")?.src?.split("/").pop() || "Unnamed video";
                    if (playedTitles.has(title)) return;
                    playedTitles.add(title);
                    const section = video.closest("section")?.id || "";
                    logEvent("video_play", {
                        target: title,
                        label: title,
                        elementType: "video",
                        section
                    });
                });
            });
        }

        const normalizeBooleanFlag = (value) =>
            value === true || String(value || "").toLowerCase() === "true";

        const normalizeGigEntry = (gig = {}, id = "") => {
            const legacyHidden = normalizeBooleanFlag(gig?.hidden);
            const hideFromEpk = Object.prototype.hasOwnProperty.call(gig, "hideFromEpk")
                ? normalizeBooleanFlag(gig?.hideFromEpk)
                : legacyHidden;

            return {
                id,
                date: String(gig?.date || "").trim(),
                event: String(gig?.event || "").trim(),
                venue: String(gig?.venue || "").trim(),
                city: String(gig?.city || "").trim(),
                ticketUrl: normalizePublicUrl(gig?.ticketUrl),
                imageUrl: normalizeImageUrl(gig?.imageUrl),
                hideFromEpk
            };
        };

        const isGigHiddenFromEpk = (gig) => gig?.hideFromEpk === true;
        const parseGigDate = (value) => {
            if (!value) {
                return null;
            }

            if (value instanceof Date) {
                return Number.isNaN(value.getTime()) ? null : value;
            }

            if (typeof value === "object" && typeof value.seconds === "number") {
                const fromTimestamp = new Date(value.seconds * 1000);
                return Number.isNaN(fromTimestamp.getTime()) ? null : fromTimestamp;
            }

            if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
                const fromDateInput = new Date(`${value.trim()}T00:00:00`);
                return Number.isNaN(fromDateInput.getTime()) ? null : fromDateInput;
            }

            const parsed = new Date(value);
            return Number.isNaN(parsed.getTime()) ? null : parsed;
        };

        const londonDay = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/London'}).format(new Date());
        const today = parseGigDate(londonDay);
        today.setHours(0, 0, 0, 0);

        const gigsRef = collection(db, "gigs");

        const loadPublicGigMirror = async () => {
            try {
                const mirrorSnapshot = await getDoc(doc(db, "gigs", PUBLIC_MIRROR_DOC_ID));
                if (!mirrorSnapshot.exists()) {
                    return { found: false, items: [] };
                }

                const items = mirrorSnapshot.data()?.items;
                if (!Array.isArray(items)) {
                    return { found: false, items: [] };
                }

                return {
                    found: true,
                    items: items
                        .map((gig, index) => normalizeGigEntry(gig, String(gig?.id || `gig-${index + 1}`)))
                        .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))
                };
            } catch (error) {
                console.warn("Could not load public gigs mirror.", error);
                return { found: false, items: [] };
            }
        };

        const renderGigItem = (gig, formattedDate) => {
            const li = document.createElement("li");
            li.className = "gig-item";

            const date = document.createElement("div");
            date.className = "gig-date";
            date.textContent = formattedDate;

            const content = document.createElement("div");
            content.className = "gig-content";

            const main = document.createElement("div");
            main.className = "gig-main";

            const strong = document.createElement("strong");
            strong.textContent = gig.event || "Live show";
            main.appendChild(strong);

            const venueLine = document.createElement("div");
            venueLine.className = "gig-venue";
            venueLine.textContent = [gig.venue, gig.city].filter(Boolean).join(", ");

            li.appendChild(date);
            content.appendChild(main);
            content.appendChild(venueLine);
            li.appendChild(content);

            return li;
        };

        try {
            const mirroredGigs = await loadPublicGigMirror();
            let gigEntries = mirroredGigs.items;

            if (!mirroredGigs.found) {
                let snapshot;
                try {
                    snapshot = await getDocs(query(gigsRef, orderBy("date", "asc")));
                } catch (error) {
                    console.warn("Falling back to unordered gig load.", error);
                    snapshot = await getDocs(gigsRef);
                }

                gigEntries = snapshot.docs
                    .filter((gigDoc) => gigDoc.id !== PUBLIC_MIRROR_DOC_ID)
                    .map((gigDoc) => normalizeGigEntry(gigDoc.data(), gigDoc.id))
                    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
            }

            const pastEl = document.getElementById("past-gigs");
            const upcomingEl = document.getElementById("upcoming-gigs");
            pastEl.replaceChildren();
            upcomingEl.replaceChildren();
            const getGigSortTime = (gig, fallback = Number.MAX_SAFE_INTEGER) => {
                const date = parseGigDate(gig.date);
                return date ? date.getTime() : fallback;
            };
            const appendGigToList = (gig, listEl) => {
                const gigDate = parseGigDate(gig.date);
                const gigDateOnly = gigDate ? new Date(gigDate) : null;
                if (gigDateOnly) {
                    gigDateOnly.setHours(0, 0, 0, 0);
                }

                const formattedDate = gigDateOnly
                    ? gigDateOnly.toLocaleDateString("en-GB", {
                        year: "numeric",
                        month: "short",
                        day: "numeric"
                    })
                    : (gig.date || "Date TBC");

                listEl.appendChild(renderGigItem(gig, formattedDate));
            };
            const visibleGigs = gigEntries.filter(gig => !isGigHiddenFromEpk(gig));

            if (!visibleGigs.length) {
                pastEl.innerHTML = `<li class="gig-empty">No previous shows listed.</li>`;
                upcomingEl.innerHTML = `<li class="gig-empty">No upcoming dates announced.</li>`;
            } else {
                const pastGigs = [];
                const upcomingGigs = [];

                visibleGigs.forEach(gig => {
                    const gigDate = parseGigDate(gig.date);
                    const gigDateOnly = gigDate ? new Date(gigDate) : null;
                    if (gigDateOnly) {
                        gigDateOnly.setHours(0, 0, 0, 0);
                    }

                    if (gigDateOnly && gigDateOnly < today) {
                        pastGigs.push(gig);
                    } else {
                        upcomingGigs.push(gig);
                    }
                });

                pastGigs
                    .sort((a, b) => getGigSortTime(b, Number.MIN_SAFE_INTEGER) - getGigSortTime(a, Number.MIN_SAFE_INTEGER))
                    .forEach(gig => appendGigToList(gig, pastEl));

                upcomingGigs
                    .sort((a, b) => getGigSortTime(a) - getGigSortTime(b))
                    .forEach(gig => appendGigToList(gig, upcomingEl));

                if (!pastEl.children.length) {
                    pastEl.innerHTML = `<li class="gig-empty">No previous shows listed.</li>`;
                }

                if (!upcomingEl.children.length) {
                    upcomingEl.innerHTML = `<li class="gig-empty">No upcoming dates announced.</li>`;
                }
            }
            const expand = document.getElementById('expand-shows');
            const olderShows = Array.from(pastEl.querySelectorAll('.gig-item')).slice(4);
            if (olderShows.length) {
                expand.hidden = false;
                const setExpanded = expanded => {
                    olderShows.forEach(item => { item.hidden = !expanded; });
                    expand.setAttribute('aria-expanded', String(expanded));
                    expand.textContent = expanded ? 'Show fewer dates' : 'Show all ' + pastEl.children.length + ' dates';
                };
                setExpanded(false);
                expand.addEventListener('click', () => setExpanded(expand.getAttribute('aria-expanded') !== 'true'));
            }
        } catch {
            // Keep the fallback message and live dates link if the feed is unavailable.
        }
