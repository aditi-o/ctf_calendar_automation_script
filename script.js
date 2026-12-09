/****************************************************
 * OWASP PCCOE - CTF CALENDAR AUTOMATION
 *
 * SOURCES:
 *   1. CTFtime
 *   2. Unstop
 *   3. CTF7
 *
 * FLOW:
 *
 *   Fetch all platforms
 *          ↓
 *   Normalize events
 *          ↓
 *   Remove duplicates between platforms
 *          ↓
 *   Read existing Notion events
 *          ↓
 *   Compare
 *          ↓
 *   Add ONLY new CTFs
 *
 * MAIN FUNCTION:
 *   syncAllCTFs()
 ****************************************************/


/****************************************************
 * MAIN FUNCTION
 ****************************************************/

function syncAllCTFs() {

    Logger.log("======================================");
    Logger.log("OWASP PCCOE CTF SYNC STARTED");
    Logger.log("======================================");


    /**************************************************
     * 1. FETCH FROM ALL PLATFORMS
     **************************************************/

    let allCTFs = [];


    // CTFtime

    try {

        const ctftimeEvents =
            fetchCTFtime();

        Logger.log(
            "CTFtime fetched: " +
            ctftimeEvents.length
        );

        allCTFs =
            allCTFs.concat(ctftimeEvents);

    } catch (error) {

        Logger.log(
            "CTFtime ERROR: " +
            error.message
        );

    }


    // Unstop

    try {

        const unstopEvents =
            fetchUnstop();

        Logger.log(
            "Unstop fetched: " +
            unstopEvents.length
        );

        allCTFs =
            allCTFs.concat(unstopEvents);

    } catch (error) {

        Logger.log(
            "Unstop ERROR: " +
            error.message
        );

    }


    // CTF7

    try {

        const ctf7Events =
            fetchCTF7();

        Logger.log(
            "CTF7 fetched: " +
            ctf7Events.length
        );

        allCTFs =
            allCTFs.concat(ctf7Events);

    } catch (error) {

        Logger.log(
            "CTF7 ERROR: " +
            error.message
        );

    }


    Logger.log(
        "Total fetched from all platforms: " +
        allCTFs.length
    );


    /**************************************************
     * 2. REMOVE DUPLICATES BETWEEN PLATFORMS
     **************************************************/

    const uniqueCTFs =
        removeDuplicateCTFs(allCTFs);


    Logger.log(
        "Unique CTFs after cross-platform deduplication: " +
        uniqueCTFs.length
    );


    /**************************************************
     * 3. GET EXISTING NOTION EVENTS
     **************************************************/

    const props =
        PropertiesService.getScriptProperties();


    const token =
        props.getProperty("NOTION_TOKEN");


    const databaseId =
        props.getProperty("NOTION_DATABASE_ID");


    if (!token || !databaseId) {

        throw new Error(
            "NOTION_TOKEN or NOTION_DATABASE_ID is missing."
        );

    }


    const existingCTFs =
        getExistingNotionEvents(
            token,
            databaseId
        );


    Logger.log(
        "Existing CTFs in Notion: " +
        existingCTFs.size
    );


    /**************************************************
     * 4. FIND NEW CTFs
     **************************************************/

    let newCTFs = [];


    uniqueCTFs.forEach(function (ctf) {

        const key =
            makeCTFKey(ctf);


        if (
            existingCTFs.has(key)
        ) {

            Logger.log(
                "Already in Notion: " +
                ctf.name
            );

        } else {

            newCTFs.push(ctf);

        }

    });


    Logger.log(
        "New CTFs to add: " +
        newCTFs.length
    );


    /**************************************************
     * 5. ADD ONLY NEW CTFs TO NOTION
     **************************************************/

    let created = 0;


    newCTFs.forEach(function (ctf) {

        try {

            createNotionCTF(
                token,
                databaseId,
                ctf
            );


            created++;


            Logger.log(
                "Added to Notion: " +
                ctf.name
            );


        } catch (error) {

            Logger.log(
                "Failed to add: " +
                ctf.name +
                " | " +
                error.message
            );

        }

    });


    /**************************************************
     * SUMMARY
     **************************************************/

    Logger.log("======================================");
    Logger.log("CTF SYNC COMPLETE");
    Logger.log("======================================");

    Logger.log(
        "Total fetched: " +
        allCTFs.length
    );

    Logger.log(
        "Unique after deduplication: " +
        uniqueCTFs.length
    );

    Logger.log(
        "Already in Notion: " +
        (uniqueCTFs.length - newCTFs.length)
    );

    Logger.log(
        "New CTFs added: " +
        created
    );

    Logger.log("======================================");

}


/****************************************************
 * CTFtime
 ****************************************************/

function fetchCTFtime() {

    const response =
        UrlFetchApp.fetch(
            "https://ctftime.org/api/v1/events/",
            {
                method: "get",

                headers: {
                    "User-Agent":
                        "OWASP-PCCOE-CTF-Calendar/1.0"
                },

                muteHttpExceptions: true
            }
        );


    if (
        response.getResponseCode() !== 200
    ) {

        throw new Error(
            "CTFtime HTTP " +
            response.getResponseCode()
        );

    }


    const events =
        JSON.parse(
            response.getContentText()
        );


    const normalized = [];


    events.forEach(function (event) {

        if (
            !event.title ||
            !event.start
        ) {

            return;

        }


        normalized.push({

            name:
                cleanText(event.title),

            location:
                cleanText(
                    event.location ||
                    "Online"
                ),

            registrationLink:
                event.url ||
                null,

            startDate:
                event.start.substring(0, 10),

            endDate:
                event.finish
                    ? event.finish.substring(0, 10)
                    : null,

            registrationDeadline:
                null,

            source:
                "CTFtime"

        });

    });


    return normalized;

}


/****************************************************
 * Unstop
 *
 * Uses Unstop's public opportunity search endpoint.
 *
 * We request hackathons / competitions and normalize
 * them into the same structure used by CTFtime.
 ****************************************************/

function fetchUnstop() {

    const url =
        "https://unstop.com/api/public/opportunity/search-result" +
        "?opportunity=hackathons" +
        "&per_page=100" +
        "&oppstatus=open";


    const response =
        UrlFetchApp.fetch(
            url,
            {
                method: "get",

                headers: {
                    "Accept":
                        "application/json",

                    "User-Agent":
                        "Mozilla/5.0"
                },

                muteHttpExceptions: true
            }
        );


    if (
        response.getResponseCode() !== 200
    ) {

        throw new Error(
            "Unstop HTTP " +
            response.getResponseCode()
        );

    }


    const data =
        JSON.parse(
            response.getContentText()
        );


    /*
     * Expected structure:
     *
     * data.data.data
     */

    let events = [];


    if (
        data &&
        data.data &&
        Array.isArray(data.data.data)
    ) {

        events =
            data.data.data;

    }


    const normalized = [];


    events.forEach(function (event) {

        if (!event.title) {
            return;
        }


        /*
         * Unstop listings can contain hackathons
         * and other competition-style opportunities.
         *
         * Keep CTF-like listings only.
         */

        const searchableText =
            (
                event.title +
                " " +
                (event.description || "") +
                " " +
                JSON.stringify(
                    event.required_skills || []
                )
            ).toLowerCase();


        const isCTF =
            searchableText.includes("ctf") ||
            searchableText.includes(
                "capture the flag"
            ) ||
            searchableText.includes(
                "cyber security"
            ) ||
            searchableText.includes(
                "cybersecurity"
            ) ||
            searchableText.includes(
                "cyber security challenge"
            );


        if (!isCTF) {
            return;
        }


        /*
         * Start date
         */

        const startDate =
            extractDate(
                event.start_date ||
                event.startDate ||
                event.start_datetime
            );


        /*
         * End / registration deadline
         */

        const endDate =
            extractDate(
                event.end_date ||
                event.endDate
            );


        const registrationDeadline =
            extractDate(
                event.end_date ||
                event.endDate
            );


        /*
         * Location
         */

        const location =
            getUnstopLocation(event);


        /*
         * URL
         */

        const registrationLink =
            event.seo_url ||
            event.url ||
            event.redirect_url ||
            null;


        /*
         * If Unstop doesn't provide a start date,
         * don't create a malformed Notion event.
         */

        if (!startDate) {

            return;

        }


        normalized.push({

            name:
                cleanText(event.title),

            location:
                location,

            registrationLink:
                registrationLink,

            startDate:
                startDate,

            endDate:
                endDate,

            registrationDeadline:
                registrationDeadline,

            source:
                "Unstop"

        });

    });


    return normalized;

}


/****************************************************
 * CTF7
 *
 * CTF7 currently exposes a public events page.
 *
 * We fetch the HTML and extract event cards/links.
 ****************************************************/

function fetchCTF7() {

    const response =
        UrlFetchApp.fetch(
            "https://ctf7.com/events/",
            {
                method: "get",

                headers: {
                    "User-Agent":
                        "Mozilla/5.0"
                },

                muteHttpExceptions: true
            }
        );


    if (
        response.getResponseCode() !== 200
    ) {

        throw new Error(
            "CTF7 HTTP " +
            response.getResponseCode()
        );

    }


    const html =
        response.getContentText();


    const normalized = [];


    /*
     * Extract links from the events page.
     *
     * CTF7 pages contain event links pointing
     * toward individual event pages.
     */

    const linkRegex =
        /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;


    let match;


    while (
        (match =
            linkRegex.exec(html)) !== null
    ) {

        let url =
            match[1];


        let text =
            stripHtml(
                match[2]
            );


        if (!text) {
            continue;
        }


        /*
         * Only keep CTF-related links.
         */

        const combined =
            (
                text +
                " " +
                url
            ).toLowerCase();


        if (
            !combined.includes("ctf")
        ) {

            continue;

        }


        /*
         * Ignore generic events page links.
         */

        if (
            url.includes("/events") &&
            !url.includes("event/")
        ) {

            continue;

        }


        /*
         * Make absolute URL
         */

        if (
            url.startsWith("/")
        ) {

            url =
                "https://ctf7.com" +
                url;

        }


        /*
         * Extract date from nearby HTML.
         *
         * We will first try to find a date near
         * the event link.
         */

        const surroundingText =
            getSurroundingText(
                html,
                match.index
            );


        const date =
            extractDateFromText(
                surroundingText
            );


        if (!date) {

            /*
             * Without a start date we cannot safely
             * create the Notion Date field.
             */

            continue;

        }


        normalized.push({

            name:
                cleanText(text),

            location:
                "Online",

            registrationLink:
                url,

            startDate:
                date,

            endDate:
                null,

            registrationDeadline:
                null,

            source:
                "CTF7"

        });

    }


    /*
     * Remove duplicate links/names created by
     * repeated HTML elements.
     */

    return removeDuplicateCTFs(
        normalized
    );

}


/****************************************************
 * REMOVE DUPLICATES BETWEEN PLATFORMS
 ****************************************************/

function removeDuplicateCTFs(ctfs) {

    const map =
        new Map();


    ctfs.forEach(function (ctf) {

        const key =
            makeCTFKey(ctf);


        if (!map.has(key)) {

            map.set(
                key,
                ctf
            );

            return;

        }


        /*
         * Same CTF exists on multiple platforms.
         *
         * Merge useful information instead of
         * throwing one record away.
         */

        const existing =
            map.get(key);


        map.set(
            key,
            mergeCTFs(
                existing,
                ctf
            )
        );

    });


    return Array.from(
        map.values()
    );

}


/****************************************************
 * MERGE TWO COPIES OF THE SAME CTF
 ****************************************************/

function mergeCTFs(
    first,
    second
) {

    return {

        name:
            first.name ||
            second.name,

        location:
            chooseValue(
                first.location,
                second.location,
                "Online"
            ),

        registrationLink:
            chooseValue(
                first.registrationLink,
                second.registrationLink,
                null
            ),

        startDate:
            chooseValue(
                first.startDate,
                second.startDate,
                null
            ),

        endDate:
            chooseValue(
                first.endDate,
                second.endDate,
                null
            ),

        registrationDeadline:
            chooseValue(
                first.registrationDeadline,
                second.registrationDeadline,
                null
            ),

        source:
            combineSources(
                first.source,
                second.source
            )

    };

}


/****************************************************
 * CREATE UNIQUE KEY
 ****************************************************/

function makeCTFKey(ctf) {

    const normalizedName =
        normalizeName(
            ctf.name
        );


    return (
        normalizedName +
        "|" +
        ctf.startDate
    );

}


/****************************************************
 * NORMALIZE NAME
 ****************************************************/

function normalizeName(name) {

    return String(name || "")
        .toLowerCase()
        .replace(
            /[^a-z0-9]+/g,
            " "
        )
        .replace(
            /\s+/g,
            " "
        )
        .trim();

}


/****************************************************
 * GET EXISTING NOTION EVENTS
 ****************************************************/

function getExistingNotionEvents(
    token,
    databaseId
) {

    const existing =
        new Set();


    let hasMore = true;

    let cursor = null;


    /*
     * Notion returns results in pages.
     *
     * This loop prevents duplicates when your
     * database grows beyond the first 100 rows.
     */

    while (hasMore) {

        const body = {};


        if (cursor) {

            body.start_cursor =
                cursor;

        }


        const response =
            UrlFetchApp.fetch(

                "https://api.notion.com/v1/databases/" +
                databaseId +
                "/query",

                {

                    method: "post",

                    headers: {

                        "Authorization":
                            "Bearer " + token,

                        "Content-Type":
                            "application/json",

                        "Notion-Version":
                            "2022-06-28"

                    },

                    payload:
                        JSON.stringify(body),

                    muteHttpExceptions: true

                }

            );


        if (
            response.getResponseCode() !== 200
        ) {

            throw new Error(
                "Notion query failed: " +
                response.getResponseCode() +
                "\n" +
                response.getContentText()
            );

        }


        const data =
            JSON.parse(
                response.getContentText()
            );


        data.results.forEach(
            function (page) {

                const nameProperty =
                    page.properties["Name"];


                const dateProperty =
                    page.properties["Date"];


                if (
                    !nameProperty ||
                    !nameProperty.title ||
                    nameProperty.title.length === 0
                ) {

                    return;

                }


                if (
                    !dateProperty ||
                    !dateProperty.date
                ) {

                    return;

                }


                const name =
                    nameProperty
                        .title[0]
                        .plain_text;


                const startDate =
                    dateProperty
                        .date
                        .start
                        .substring(0, 10);


                const key =
                    normalizeName(name) +
                    "|" +
                    startDate;


                existing.add(key);

            }
        );


        hasMore =
            data.has_more;


        cursor =
            data.next_cursor;

    }


    return existing;

}


/****************************************************
 * CREATE EVENT IN NOTION
 ****************************************************/

function createNotionCTF(
    token,
    databaseId,
    ctf
) {

    const properties = {


        /**********************************************
         * Name
         **********************************************/

        "Name": {

            title: [

                {
                    text: {

                        content:
                            ctf.name

                    }

                }

            ]

        },


        /**********************************************
         * Location
         **********************************************/

        "Location": {

            rich_text: [

                {
                    text: {

                        content:
                            ctf.location ||
                            "Online"

                    }

                }

            ]

        },


        /**********************************************
         * Registration Link
         **********************************************/

        "Registration Link": {

            url:
                ctf.registrationLink ||
                null

        },


        /**********************************************
         * Date
         **********************************************/

        "Date": {

            date: {

                start:
                    ctf.startDate,

                end:
                    ctf.endDate ||
                    null

            }

        },


        /**********************************************
         * Registration Deadline
         *
         * IMPORTANT:
         * There is a trailing space after
         * "Registration " because this is the
         * exact property name in your Notion DB.
         **********************************************/

        "Last Date of Registration ": {

            date:
                ctf.registrationDeadline
                    ? {
                        start:
                            ctf.registrationDeadline
                    }
                    : null

        }

    };


    const response =
        UrlFetchApp.fetch(

            "https://api.notion.com/v1/pages",

            {

                method: "post",

                headers: {

                    "Authorization":
                        "Bearer " + token,

                    "Content-Type":
                        "application/json",

                    "Notion-Version":
                        "2022-06-28"

                },

                payload:
                    JSON.stringify({

                        parent: {

                            database_id:
                                databaseId

                        },

                        properties:
                            properties

                    }),

                muteHttpExceptions: true

            }

        );


    if (
        response.getResponseCode() !== 200
    ) {

        throw new Error(
            "Notion creation failed: " +
            response.getResponseCode() +
            "\n" +
            response.getContentText()
        );

    }

}


/****************************************************
 * HELPER:
 * CLEAN TEXT
 ****************************************************/

function cleanText(text) {

    return stripHtml(
        String(text || "")
    )
        .replace(
            /\s+/g,
            " "
        )
        .trim();

}


/****************************************************
 * HELPER:
 * STRIP HTML
 ****************************************************/

function stripHtml(text) {

    return String(text || "")
        .replace(
            /<[^>]*>/g,
            " "
        )
        .replace(
            /&nbsp;/gi,
            " "
        )
        .replace(
            /&amp;/gi,
            "&"
        )
        .replace(
            /&quot;/gi,
            '"'
        )
        .replace(
            /&#39;/gi,
            "'"
        )
        .replace(
            /&lt;/gi,
            "<"
        )
        .replace(
            /&gt;/gi,
            ">"
        )
        .replace(
            /\s+/g,
            " "
        )
        .trim();

}


/****************************************************
 * HELPER:
 * EXTRACT DATE FROM ISO / DATE STRING
 ****************************************************/

function extractDate(value) {

    if (!value) {
        return null;
    }


    const text =
        String(value);


    /*
     * YYYY-MM-DD
     */

    let match =
        text.match(
            /(\d{4}-\d{2}-\d{2})/
        );


    if (match) {

        return match[1];

    }


    /*
     * ISO date:
     * 2026-10-09T...
     */

    match =
        text.match(
            /(\d{4}-\d{2}-\d{2})T/
        );


    if (match) {

        return match[1];

    }


    return null;

}


/****************************************************
 * HELPER:
 * EXTRACT DATE FROM HUMAN TEXT
 ****************************************************/

function extractDateFromText(text) {

    if (!text) {
        return null;
    }


    /*
     * 09 October 2026
     * 9 October 2026
     */

    let match =
        text.match(
            /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/i
        );


    if (match) {

        return convertDateParts(
            match[1],
            match[2],
            match[3]
        );

    }


    /*
     * October 09, 2026
     */

    match =
        text.match(
            /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b/i
        );


    if (match) {

        return convertDateParts(
            match[2],
            match[1],
            match[3]
        );

    }


    /*
     * DD/MM/YYYY
     */

    match =
        text.match(
            /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/
        );


    if (match) {

        return (
            match[3] +
            "-" +
            pad2(match[2]) +
            "-" +
            pad2(match[1])
        );

    }


    return null;

}


/****************************************************
 * HELPER:
 * CONVERT DATE PARTS
 ****************************************************/

function convertDateParts(
    day,
    month,
    year
) {

    const months = {

        january: "01",
        february: "02",
        march: "03",
        april: "04",
        may: "05",
        june: "06",
        july: "07",
        august: "08",
        september: "09",
        october: "10",
        november: "11",
        december: "12"

    };


    const monthNumber =
        months[
        String(month).toLowerCase()
        ];


    if (!monthNumber) {
        return null;
    }


    return (
        year +
        "-" +
        monthNumber +
        "-" +
        pad2(day)
    );

}


/****************************************************
 * HELPER:
 * PAD NUMBER
 ****************************************************/

function pad2(value) {

    return String(value)
        .padStart(2, "0");

}


/****************************************************
 * HELPER:
 * UNSTOP LOCATION
 ****************************************************/

function getUnstopLocation(event) {

    if (
        typeof event.location === "string" &&
        event.location.trim()
    ) {

        return cleanText(
            event.location
        );

    }


    if (
        event.address_with_country_logo
    ) {

        const address =
            event.address_with_country_logo;


        const parts = [

            address.city,
            address.state,
            address.country

        ];


        const location =
            parts
                .filter(Boolean)
                .join(", ");


        if (location) {

            return cleanText(
                location
            );

        }

    }


    /*
     * Some Unstop records use mode.
     */

    if (
        event.mode
    ) {

        return cleanText(
            event.mode
        );

    }


    return "Online";

}


/****************************************************
 * HELPER:
 * GET HTML SURROUNDING EVENT
 ****************************************************/

function getSurroundingText(
    html,
    position
) {

    const start =
        Math.max(
            0,
            position - 1500
        );


    const end =
        Math.min(
            html.length,
            position + 1500
        );


    return stripHtml(
        html.substring(
            start,
            end
        )
    );

}


/****************************************************
 * HELPER:
 * CHOOSE NON-EMPTY VALUE
 ****************************************************/

function chooseValue(
    first,
    second,
    fallback
) {

    if (
        first !== null &&
        first !== undefined &&
        String(first).trim() !== ""
    ) {

        return first;

    }


    if (
        second !== null &&
        second !== undefined &&
        String(second).trim() !== ""
    ) {

        return second;

    }


    return fallback;

}


/****************************************************
 * HELPER:
 * COMBINE SOURCE NAMES
 ****************************************************/

function combineSources(
    first,
    second
) {

    const sources =
        new Set();


    if (first) {

        String(first)
            .split(",")
            .forEach(function (source) {

                source =
                    source.trim();

                if (source) {
                    sources.add(source);
                }

            });

    }


    if (second) {

        String(second)
            .split(",")
            .forEach(function (source) {

                source =
                    source.trim();

                if (source) {
                    sources.add(source);
                }

            });

    }


    return Array.from(
        sources
    ).join(", ");

}