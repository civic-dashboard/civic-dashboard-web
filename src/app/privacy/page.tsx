import { Metadata } from 'next';
import { BulletedList, Text } from '@/components/ui/text-items';
import { ArticlePage } from '@/components/ui/page';
import { Section } from '@/components/ui/section';

export const metadata: Metadata = { title: 'Privacy Policy – Civic Dashboard' };

export default function Privacy() {
  return (
    <ArticlePage>
      <Section>
        <Text preset="Heading1">Privacy Policy</Text>
        <Text preset="Body">
          We strive to keep this page up to date with a simple explanation of
          what data about you we store or send to 3rd parties as part of
          operating Civic Dashboard! This project is nascent, and we're aware we
          need to flesh this out more.{' '}
          <a href="/feedback" className="classic-link">
            Let us know how we can do better!
          </a>
        </Text>
      </Section>
      <Section>
        <Text preset="Heading2">
          Data you submit to us for our features to work
        </Text>
        <Text preset="Body">
          Across the website, there are three places where you could voluntarily
          share your information with us in order to use a specific feature:
        </Text>
        <BulletedList>
          <li>
            If you sign up for our{' '}
            <a href="/join-newsletter" className="classic-link">
              newsletter
            </a>
            , we will store your email address. This information is stored on{' '}
            <a
              href="https://steadyhq.com/en/privacy"
              target="_blank"
              className="classic-link"
            >
              Steady
            </a>
            .
          </li>
          <li>
            If you{' '}
            <a href="/actions" className="classic-link">
              subscribe to a search
            </a>{' '}
            on the actions page, we will store your email address along with the
            associated search filters. This information is stored in our
            database on{' '}
            <a
              href="https://kinsta.com/legal/privacy-policy/"
              target="_blank"
              className="classic-link"
            >
              Sevalla
            </a>{' '}
            until you unsubscribe.
          </li>
          <li>
            If you fill out{' '}
            <a
              href="https://docs.google.com/forms/d/e/1FAIpQLSdTXLo01njU2E7ZJiLQHJJln3oEity1GMJnkuOIFS-63R0XiQ/viewform"
              target="_blank"
              className="classic-link"
            >
              this feedback form
            </a>
            , we will store the responses you share with us along with the date
            and timestamp of the form submission on our{' '}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              className="classic-link"
            >
              Google Drive
            </a>
            . If you fill out{' '}
            <a href="/feedback" className="classic-link">
              this feedback form
            </a>
            , the responses will be recorded on our internal{' '}
            <a
              href="https://slack.com/trust/privacy/privacy-policy"
              target="_blank"
              className="classic-link"
            >
              Slack
            </a>
            .
          </li>
        </BulletedList>
      </Section>
      <Section>
        <Text preset="Heading2">
          Data we collect to help us improve Civic Dashboard
        </Text>
        <Text preset="Body">
          We also collect analytics data to understand how people are using our
          website. We store this data alongside an anonymized time-bound
          identifier with{' '}
          <a
            href="https://umami.is/privacy"
            target="_blank"
            className="classic-link"
          >
            Umami
          </a>
          . We make this data{' '}
          <a
            href="https://eu.umami.is/share/6R9CNotgCUNEmDL5/civicdashboard.ca"
            target="_blank"
            className="classic-link"
          >
            public
          </a>{' '}
          for transparency and accountability, and so that the value of this
          data, which was created by the public, can be used by the public as
          well.
        </Text>

        <div className="overflow-x-auto font-body text-base leading-[1.5]">
          <table className="min-w-full border-collapse border border-gray-300">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800">
                <th
                  scope="col"
                  className="w-1/2 border border-gray-300 px-4 py-2 text-left font-heading font-bold"
                >
                  What We Learn
                </th>
                <th
                  scope="col"
                  className="w-1/2 border border-gray-300 px-4 py-2 text-left font-heading font-bold"
                >
                  What We Collect
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th
                  scope="row"
                  className="border border-gray-300 px-4 py-2 text-left align-top font-normal"
                >
                  In what environments are people using our website?
                </th>
                <td className="border border-gray-300 px-4 py-2 align-top">
                  <ul className="list-disc space-y-1 pl-5">
                    <li>Location: country, region, and city</li>
                    <li>Language</li>
                    <li>Browsers (eg. Chrome, iOS, Safari)</li>
                    <li>OS (eg. Windows 10/11, macOS)</li>
                    <li>Devices (Laptop/Mobile/Desktop/Tablet)</li>
                    <li>Screen (1920x1080, 800x600)</li>
                    <li>Date and time of visit</li>
                  </ul>
                </td>
              </tr>
              <tr>
                <th
                  scope="row"
                  className="border border-gray-300 px-4 py-2 text-left align-top font-normal"
                >
                  How are people finding our website?
                </th>
                <td className="border border-gray-300 px-4 py-2 align-top">
                  <ul className="list-disc space-y-1 pl-5">
                    <li>
                      Referrers (eg.{' '}
                      <a
                        href="http://google.com"
                        target="_blank"
                        className="classic-link"
                      >
                        google.com
                      </a>
                      {', '}
                      <a
                        href="http://civictech.ca"
                        target="_blank"
                        className="classic-link"
                      >
                        civictech.ca
                      </a>
                      )
                    </li>
                    <li>
                      Channels (Direct/Organic search/Referral/Organic
                      social/LLM)
                    </li>
                    <li>Domain</li>
                  </ul>
                </td>
              </tr>
              <tr>
                <th
                  scope="row"
                  className="border border-gray-300 px-4 py-2 text-left align-top font-normal"
                >
                  What do people do on our website?
                </th>
                <td className="border border-gray-300 px-4 py-2 align-top">
                  <ul className="list-disc space-y-1 pl-5">
                    <li>Path</li>
                    <li>URL</li>
                    <li>Entry Page</li>
                    <li>Exit Page</li>
                  </ul>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <Text preset="Body">
          For each of these data-points, we track the following information:
          number of visitors, visits, and views; bounce rate; and visit
          duration.
        </Text>

        <Text preset="Body">
          For example, we may know that in the past week, there were 10 visitors
          from a particular city, most of whom used the website on Thursday
          morning on their mobiles. However, none of this information is linked
          to any identifiable data– we won’t know who any of these 10 people
          are.
        </Text>

        <Text preset="Body">
          None of the information we collect is linked to the content you submit
          to the website. The pages you view and significant actions you take on
          the website are stored alongside an identifier that can't be linked
          back to you, and which is changed every month. So, we may store that
          you viewed our home page, then actions page, then filtered by certain
          tags, then submitted a comment to council, but NOT what that comment
          was.
        </Text>
      </Section>
      <Section>
        <Text preset="Heading2">Full list of 3rd party providers</Text>
        <Text preset="Body">
          Additionally, the 3rd party providers we use to host the website and
          send emails have their own privacy policies. These providers are:
        </Text>
        <BulletedList>
          <li>
            <a
              href="https://www.cloudflare.com/en-ca/privacypolicy"
              target="_blank"
              className="classic-link"
            >
              Cloudflare
            </a>{' '}
            (our web app provider)
          </li>
          <li>
            Sevalla, a service provided by{' '}
            <a
              href="https://kinsta.com/legal/privacy-policy/"
              target="_blank"
              className="classic-link"
            >
              Kinsta
            </a>{' '}
            (our primary database provider)
          </li>
          <li>
            <a
              href="https://resend.com/legal/privacy-policy"
              target="_blank"
              className="classic-link"
            >
              Resend
            </a>{' '}
            (our email service provider)
          </li>
          <li>
            <a
              href="https://steadyhq.com/en/privacy"
              target="_blank"
              className="classic-link"
            >
              Steady
            </a>{' '}
            (our newsletter provider)
          </li>
          <li>
            <a
              href="https://umami.is/privacy"
              target="_blank"
              className="classic-link"
            >
              Umami
            </a>{' '}
            (the analytics platform we use)
          </li>
          <li>
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              className="classic-link"
            >
              Google Drive
            </a>{' '}
            (where we store feedback form responses)
          </li>
          <li>
            <a
              href="https://slack.com/trust/privacy/privacy-policy"
              target="_blank"
              className="classic-link"
            >
              Slack
            </a>{' '}
            (where we store feedback form responses)
          </li>
        </BulletedList>
      </Section>
    </ArticlePage>
  );
}
