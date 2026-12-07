# PDFFigures 2.0 jar from a pinned commit (also built alone by tools/pdffigures2/build.sh)
FROM sbtscala/scala-sbt:eclipse-temurin-17.0.21_9_1.13.1_2.12.21@sha256:1d3d00b35096a23ecd94e6d11e91a7719c0339b44b9b364bd460db9d9cea08fa AS pdffigures2
ARG PDFFIGURES2_COMMIT=3d7ad46753d4a315cccd1c2bcab398380e88c534
WORKDIR /src
RUN git clone https://github.com/allenai/pdffigures2.git . && git checkout "$PDFFIGURES2_COMMIT"
RUN sbt assembly && cp pdffigures2.jar /pdffigures2.jar

FROM oven/bun:1.4.4 AS build
WORKDIR /usr/src/app

COPY core core
COPY testbed testbed
COPY tool tool

COPY package.json bun.lock tsconfig.base.json ./
RUN bun install --frozen-lockfile --production

ENV NODE_ENV=production
RUN bun build --compile ./tool/index.ts --outfile figur

FROM eagleoutice/r-run-script:3.4.1
WORKDIR /app

# Java runtime and jar for the extraction/pdffigures2 variant
COPY --from=eclipse-temurin:17.0.21_9-jre-jammy@sha256:57587209f7b7f291c66fe80c9779efa9dde4ec199160cbb5c38ec2fe27a78bc4 /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="${JAVA_HOME}/bin:${PATH}"
COPY --from=pdffigures2 /pdffigures2.jar /opt/pdffigures2/pdffigures2.jar
ENV PDFFIGURES2_JAR=/opt/pdffigures2/pdffigures2.jar

COPY --from=build /usr/src/app/figur ./figur

ENTRYPOINT [ "./figur" ]
