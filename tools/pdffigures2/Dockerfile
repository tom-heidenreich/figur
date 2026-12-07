# Builds the PDFFigures 2.0 fat jar from a pinned commit (see build.sh).
FROM sbtscala/scala-sbt:eclipse-temurin-17.0.21_9_1.13.1_2.12.21@sha256:1d3d00b35096a23ecd94e6d11e91a7719c0339b44b9b364bd460db9d9cea08fa
ARG COMMIT=3d7ad46753d4a315cccd1c2bcab398380e88c534
WORKDIR /src
RUN git clone https://github.com/allenai/pdffigures2.git . && git checkout "$COMMIT"
RUN sbt assembly && cp pdffigures2.jar /pdffigures2.jar
